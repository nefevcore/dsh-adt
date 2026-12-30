/**
 * In-process ADT-over-RFC bridge (managed mode).
 *
 * Maps local HTTP requests onto the standard function module
 * `SADT_REST_RFC_ENDPOINT` — the exact transport Eclipse ADT uses when only
 * the SAProuter NI route (DIAG/RFC) reaches the system. One HTTP request
 * becomes one RFC call: method/URI/version into `SADT_REST_REQUEST`,
 * the response (status line / headers / body) back into an HTTP response.
 *
 * HTTP↔RFC mapping ported from the MIT-licensed Python reference
 * `adt-rfc-bridge/adt_rfc_bridge.py` (SAProuter-only transport port of the
 * ADT REST surface); the RFC layer is `open-rfc` (pure JS, zero native
 * dependencies — see docs/rfc-bridge-destination-plan.md §9).
 *
 * Known transport limits (identical to the Python bridge, they are FM
 * semantics, not implementation details): every call is an independent ADT
 * session, so CSRF is synthesized and activation is a silent no-op — the
 * capability gates live in registry.ts / transport.ts.
 */

import { randomBytes } from 'node:crypto';
import type { Server as HttpServer, IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import { createServer as createNetServer, type AddressInfo, type Socket } from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { BridgeConfig } from './config.js';

/**
 * Whitelist of RFC function modules the engine may call directly (the
 * dynpro/CUA toolkit — never an arbitrary Z_ADT_ABAP_RUN!). The wrapper FMs
 * live in the local `$TMP` group ZADT_RFC_TOOLS and call the non-remote
 * SAP standard APIs (RPY_DYNPRO_READ / RPY_DYNPRO_INSERT / RS_SCRP_DELETE /
 * RS_CUA_INTERNAL_FETCH) inside the system.
 */
export const ALLOWED_RFC_FUNCTIONS: ReadonlySet<string> = new Set([
  'Z_ADT_DYNPRO_READ',
  'Z_ADT_DYNPRO_WRITE',
  'Z_ADT_DYNPRO_DELETE',
  'Z_ADT_CUA_READ',
]);

/** What the minimal RFC client surface the bridge needs looks like. */
export interface RfcClientLike {
  open(callback: (error?: Error) => void): void;
  ping(): Promise<void>;
  call(fmName: string, params: Record<string, unknown>): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

/** Seam so tests inject a fake RFC layer (the default lazily imports open-rfc). */
export type RfcClientFactory = (params: Record<string, string>, options: RfcClientOptions) => RfcClientLike;

/** Client options the default factory passes to open-rfc. */
export interface RfcClientOptions {
  /** Fixed listener port (debug); 0 = random. */
  port: number;
  /** Idle RFC disconnect in minutes; 0 = never. */
  idleTimeoutMinutes: number;
}

export interface BridgeHandle {
  name: string;
  url: string;
  port: number;
}

/** Connection parameters for one destination's RFC layer. */
export interface BridgeConnParams {
  ashost: string;
  sysnr: string;
  client: string;
  user: string;
  passwd: string;
  lang: string;
}

const SKIP_RESPONSE_HEADERS = new Set(['content-length', 'transfer-encoding', 'connection', 'keep-alive']);

/** Small non-crypto hash so passwords never sit in a cache key string. */
function hashSecret(value: string): string {
  let hash = 5381;
  for (let i = 0; i < value.length; i++) hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

interface BridgeSlot {
  handle: BridgeHandle;
  server: HttpServer;
  conn: BridgeConnParams;
  options: RfcClientOptions;
  /** Identity of everything that shapes the RFC connection. */
  key: string;
  client?: RfcClientLike;
  /** Serializes RFC calls per destination (lock, like the Python bridge). */
  chain: Promise<unknown>;
  idleTimer?: NodeJS.Timeout;
  lastUsed: number;
  /** Local loopback proxy port for a SAProuter-routed RFC connection. */
  sapProxyPort?: number;
  /** Closes the local SAProuter proxy listener (when started). */
  closeSapProxy?: () => Promise<void>;
}

export type BridgeLogger = (level: 'info' | 'warn' | 'error', message: string) => void;

/**
 * Hosts the managed bridges: one loopback HTTP listener per bridge
 * destination, each mapping requests onto `SADT_REST_RFC_ENDPOINT` over a
 * lazily-opened RFC connection. No child processes — everything lives in the
 * plugin process, so teardown is plain `stop()`/`dispose()`.
 */
export class BridgeManager {
  private readonly slots = new Map<string, BridgeSlot>();
  private readonly logger?: BridgeLogger;
  private readonly clientFactory: RfcClientFactory;

  constructor(options: { logger?: BridgeLogger; clientFactory?: RfcClientFactory } = {}) {
    this.logger = options.logger;
    this.clientFactory = options.clientFactory ?? defaultRfcClientFactory;
  }

  /**
   * Return the (reused) bridge handle for a destination, creating the
   * listener when absent or when the connection identity changed. The RFC
   * connection itself opens lazily on the first request.
   */
  async ensure(
    name: string,
    bridge: BridgeConfig,
    conn: BridgeConnParams,
  ): Promise<BridgeHandle> {
    if (this.clientFactory === defaultRfcClientFactory) await preloadOpenRfc();
    const options: RfcClientOptions = {
      port: bridge.port ?? 0,
      idleTimeoutMinutes: bridge.idleTimeoutMinutes ?? 10,
    };
    const key = JSON.stringify({
      a: conn.ashost,
      s: conn.sysnr,
      c: conn.client,
      u: conn.user,
      p: hashSecret(conn.passwd),
      l: conn.lang,
      r: bridge.saprouter ?? '',
      o: options,
    });
    const existing = this.slots.get(name);
    if (existing && existing.key === key) return existing.handle;
    if (existing) await this.stop(name);
    const handle = await this.startListener(name, conn, options, key, bridge.saprouter);
    return handle;
  }

  /**
   * Local TCP proxy to SAProuter: open-rfc's public Client does not route
   * through SAProuter itself, so we bind a loopback port, negotiate an
   * NI_ROUTE per connection with open-rfc's (version-locked) saprouter
   * transport module, and feed open-rfc's direct Client via gwhost/gwserv.
   */
  private async startSapProxy(routePrefix: string, conn: BridgeConnParams): Promise<{ port: number; close: () => Promise<void> }> {
    const pkgUrl = import.meta.resolve('open-rfc/package.json');
    const tunnelPath = fileURLToPath(new URL('dist/src/transport/saprouter-tunnel.js', pkgUrl));
    const mod = (await import(pathToFileURL(tunnelPath).href)) as {
      connectSapRouterRoute: (route: string, opts?: Record<string, unknown>) => Promise<{
        socket: Socket;
        initialData?: Buffer;
      }>;
    };
    const sysnr = String(conn.sysnr).padStart(2, '0');
    const gatewayPort = 3300 + Number(sysnr);
    const route = `${routePrefix.replace(/\/+$/, '')}/H/${conn.ashost}/S/${gatewayPort}`;
    const server = createNetServer(async (sock) => {
      try {
        const routed = await mod.connectSapRouterRoute(route, { connectTimeoutMs: 20_000, handshakeTimeoutMs: 20_000 });
        if (routed.initialData?.length) sock.write(routed.initialData);
        routed.socket.on('data', (d) => sock.write(d));
        routed.socket.on('close', () => sock.destroy());
        routed.socket.on('error', () => sock.destroy());
        sock.on('data', (d) => routed.socket.write(d));
        sock.on('close', () => routed.socket.destroy());
        sock.on('error', () => routed.socket.destroy());
        routed.socket.resume?.();
      } catch (error) {
        this.logger?.('error', `saprouter proxy route failed: ${(error as Error).message}`);
        sock.destroy();
      }
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const port = (server.address() as AddressInfo).port;
    return {
      port,
      close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    };
  }

  private async startListener(
    name: string,
    conn: BridgeConnParams,
    options: RfcClientOptions,
    key: string,
    saprouter?: string,
  ): Promise<BridgeHandle> {
    const proxy = saprouter ? await this.startSapProxy(saprouter, conn) : undefined;
    return new Promise((resolve, reject) => {
      const slot: BridgeSlot = {
        handle: { name, url: '', port: 0 },
        server: undefined as never,
        conn,
        options,
        key,
        chain: Promise.resolve(),
        lastUsed: Date.now(),
        sapProxyPort: proxy?.port,
        closeSapProxy: proxy?.close,
      };
      const server = createServer((req, res) => {
        this.handleRequest(slot, req, res).catch((error) => {
          this.logger?.('error', `bridge[${name}] request failed: ${(error as Error).message}`);
          if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
          res.end(`[BRIDGE] ${(error as Error).message}`);
        });
      });
      slot.server = server;
      server.on('error', (error) => {
        this.logger?.('error', `bridge[${name}] listener error: ${(error as Error).message}`);
        this.slots.delete(name);
        reject(error);
      });
      server.listen(options.port, '127.0.0.1', () => {
        const { port } = server.address() as AddressInfo;
        slot.handle = { name, url: `http://127.0.0.1:${port}`, port };
        this.slots.set(name, slot);
        this.logger?.(
          'info',
          `bridge[${name}] listening on 127.0.0.1:${port} -> RFC ${conn.ashost} sysnr ${conn.sysnr} client ${conn.client}`,
        );
        resolve(slot.handle);
      });
    });
  }

  /** One HTTP request → SADT_REST_RFC_ENDPOINT → one HTTP response. */
  private async handleRequest(slot: BridgeSlot, req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readBody(req);
    // The FM rejects HTTP HEAD (400) — issue GET and drop the body for HEAD.
    const isHead = req.method === 'HEAD';
    const fmMethod = isHead ? 'GET' : req.method ?? 'GET';
    const url = req.url ?? '/';
    const headers = Object.entries(req.headers).flatMap(([name, value]) =>
      Array.isArray(value) ? value.map((v) => [name, v] as const) : value !== undefined ? ([[name, value]] as const) : [],
    );
    // CSRF: the FM path has no HTTP session, so no real token exists. Answer
    // a fetch request with a synthesized token — the FM is authenticated by
    // the RFC logon and never validates it (same as the Python bridge).
    const csrfFetch = headers.some(
      ([name, value]) => name.toLowerCase() === 'x-csrf-token' && String(value).trim().toLowerCase() === 'fetch',
    );

    slot.chain = slot.chain.then(async () => {
      const request = {
        REQUEST_LINE: { METHOD: fmMethod, URI: url, VERSION: 'HTTP/1.1' },
        HEADER_FIELDS: headers.map(([NAME, VALUE]) => ({ NAME: String(NAME), VALUE: String(VALUE) })),
        MESSAGE_BODY: body,
      };
      const client = await this.clientOf(slot);
      const result = (await client.call('SADT_REST_RFC_ENDPOINT', { REQUEST: request })) as {
        RESPONSE?: {
          STATUS_LINE?: { STATUS_CODE?: string | number; REASON_PHRASE?: string };
          HEADER_FIELDS?: Array<{ NAME: string; VALUE: string }>;
          MESSAGE_BODY?: Uint8Array | string;
        };
      };
      slot.lastUsed = Date.now();
      this.armIdleTimer(slot);
      const r = result.RESPONSE ?? {};
      const status = Number(r.STATUS_LINE?.STATUS_CODE) || 200;
      const reason = r.STATUS_LINE?.REASON_PHRASE || '';
      const outHeaders = (r.HEADER_FIELDS ?? []).filter((h) => !SKIP_RESPONSE_HEADERS.has(h.NAME.toLowerCase()));
      if (isHead) {
        res.writeHead(status, reason, outHeaders.map((h) => [h.NAME, h.VALUE]));
        res.end();
        return;
      }
      if (csrfFetch) outHeaders.push({ NAME: 'x-csrf-token', VALUE: randomBytes(24).toString('base64') });
      res.writeHead(status, reason, outHeaders.map((h) => [h.NAME, h.VALUE]));
      const responseBody = r.MESSAGE_BODY;
      res.end(responseBody === undefined ? undefined : Buffer.from(responseBody as Uint8Array));
    });
    await slot.chain;
  }

  /** Lazily open (and on failure, drop) the RFC connection of a slot. */
  private async clientOf(slot: BridgeSlot): Promise<RfcClientLike> {
    if (slot.client) return slot.client;
    const client = this.clientFactory(
      {
        ashost: slot.conn.ashost,
        sysnr: slot.conn.sysnr,
        client: slot.conn.client,
        user: slot.conn.user,
        passwd: slot.conn.passwd,
        lang: slot.conn.lang,
        ...(slot.sapProxyPort !== undefined
          ? { gwhost: '127.0.0.1', gwserv: String(slot.sapProxyPort) }
          : {}),
      },
      slot.options,
    );
    await new Promise<void>((resolve, reject) => {
      client.open((error) => (error ? reject(error) : resolve()));
    });
    slot.client = client;
    this.logger?.(
      'info',
      `bridge[${slot.handle.name}] RFC connection opened (${slot.conn.ashost} client ${slot.conn.client})`,
    );
    return client;
  }

  private armIdleTimer(slot: BridgeSlot): void {
    const minutes = slot.options.idleTimeoutMinutes;
    if (!minutes) return;
    clearTimeout(slot.idleTimer);
    slot.idleTimer = setTimeout(() => {
      if (slot.client) {
        this.logger?.('info', `bridge[${slot.handle.name}] idle ${minutes}min — closing RFC connection`);
        void slot.client.close().catch(() => undefined);
        slot.client = undefined;
      }
    }, minutes * 60_000);
    slot.idleTimer.unref?.();
  }

  status(name: string): BridgeHandle | undefined {
    return this.slots.get(name)?.handle;
  }

  /**
   * Call one WHITELISTED wrapper FM on a bridge destination (dynpro/CUA
   * toolkit). Arbitrary FMs (especially Z_ADT_ABAP_RUN) are refused — the
   * whitelist is the security boundary.
   */
  async callFm(name: string, fmName: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const fm = fmName.toUpperCase();
    if (!ALLOWED_RFC_FUNCTIONS.has(fm)) {
      throw new Error(
        `[BRIDGE] RFC function module '${fm}' is not on the whitelist ` +
          `(${[...ALLOWED_RFC_FUNCTIONS].join(', ')}) — arbitrary FM calls are never exposed`,
      );
    }
    const slot = this.slots.get(name);
    if (!slot) {
      throw new Error(`[BRIDGE] destination '${name}' has no active bridge/RFC connection (configure a bridge block first)`);
    }
    let result: Record<string, unknown> = {};
    slot.chain = slot.chain.then(async () => {
      const client = await this.clientOf(slot);
      result = await client.call(fm, params);
      slot.lastUsed = Date.now();
      this.armIdleTimer(slot);
    });
    await slot.chain;
    return result;
  }

  /** Stop one destination's listener and RFC connection. */
  async stop(name: string): Promise<void> {
    const slot = this.slots.get(name);
    if (!slot) return;
    this.slots.delete(name);
    clearTimeout(slot.idleTimer);
    if (slot.client) await slot.client.close().catch(() => undefined);
    slot.client = undefined;
    if (slot.closeSapProxy) await slot.closeSapProxy().catch(() => undefined);
    await new Promise<void>((resolve) => slot.server.close(() => resolve()));
    this.logger?.('info', `bridge[${name}] stopped`);
  }

  /** Stop everything whose name is NOT in `keep` (reload pruning). */
  async prune(keep: ReadonlySet<string>): Promise<void> {
    await Promise.all([...this.slots.keys()].filter((name) => !keep.has(name)).map((name) => this.stop(name)));
  }

  async dispose(): Promise<void> {
    await Promise.all([...this.slots.keys()].map((name) => this.stop(name)));
  }
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** Locked dependency version (see M0 spike: open-rfc 0.2.5). */
export const openRfcVersion = '0.2.5';

/**
 * Default RFC layer: open-rfc Client with the live serializer policy a deep
 * structure like SADT_REST_REQUEST requires (M0 spike evidence: without it
 * open-rfc rejects the call with `live-decision-required`). NW 7.5x systems
 * use classic-xRFC, as the pyrfc reference bridge proves.
 */
const defaultRfcClientFactory: RfcClientFactory = (params) => {
  if (!openRfcModule) {
    throw new Error('[BRIDGE] open-rfc was not preloaded before creating a client (internal error)');
  }
  const mod = openRfcModule as { Client: new (p: Record<string, string>, o: unknown) => RfcClientLike };
  return new mod.Client(params, {
    recursiveSerializerPolicy: {
      profile: 'abap-7.50',
      observation: { defaultSerializer: 'classic-xrfc', basxmlDisabledSerializer: 'classic-xrfc' },
    },
  });
};

let openRfcModule: unknown | undefined;

/** Preload open-rfc (idempotent); throws a loadable, actionable error. */
export async function preloadOpenRfc(): Promise<void> {
  if (openRfcModule) return;
  try {
    openRfcModule = await import('open-rfc');
  } catch (error) {
    throw new Error(
      `[BRIDGE] the open-rfc dependency could not be loaded — reinstall the plugin (npm install) ` +
        `or check node_modules: ${(error as Error).message}`,
    );
  }
}
