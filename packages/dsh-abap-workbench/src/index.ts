/**
 * @nefevcore/abap-adt-workbench — host half.
 *
 * Profile-level service (`abapWorkbench`) backing the browser ABAP Workbench:
 *
 *  - a session-scoped store of system reads and adt_* edit diffs (the page is
 *    a virtual workspace: one file per SAP object, one diff per edit);
 *  - an authenticated JSON route on the Connection `/api` channel
 *    (`POST /api/abap-workbench`), so the browser never talks to SAP directly
 *    and the existing browser session/auth fence stays in charge;
 *  - a provider seam the `abap-adt` preset plugin attaches at mount. The
 *    Workbench deliberately owns NO ADT protocol logic: reads, searches and
 *    version comparisons execute in the session's live registry, under its
 *    destination table, permission policy and credential resolver.
 *
 * The page client lives in `./client.js` (a `window.__ModuleLoader__` factory).
 */
import { randomUUID } from 'node:crypto';
import type { Context } from '@deepseek-ai/cordis';
import type {
  WorkbenchChangeInput,
  WorkbenchChangeSummary,
  WorkbenchDestination,
  WorkbenchDiffRequest,
  WorkbenchPackageRequest,
  WorkbenchPackagesRequest,
  WorkbenchProvider,
  WorkbenchReadInput,
  WorkbenchReadRequest,
  WorkbenchReadSummary,
  WorkbenchSearchRequest,
  WorkbenchSink,
} from './types.js';

export type * from './types.js';

export const name = 'abap-workbench';

/** Exact Fetch route on the authenticated Connection channel. */
const API_PATH = '/api/abap-workbench';
/** Complete sources kept for a change: larger objects are still diffed but clipped. */
const MAX_SOURCE_CHARS = 512 * 1024;
/** Unified diff text kept per change. */
const MAX_DIFF_CHARS = 256 * 1024;
const MAX_CHANGES_PER_SESSION = 200;
const MAX_READS_PER_SESSION = 60;

interface ChangeRecord extends WorkbenchChangeInput {
  id: string;
  at: string;
}

interface ReadRecord {
  id: string;
  destination: string;
  type: string;
  name: string;
  uri?: string;
  description?: string;
  totalLines?: number;
  at: string;
}

interface BaselineRecord {
  destination: string;
  type: string;
  name: string;
  uri?: string;
  source: string;
  at: string;
}

/** Route shape the Connection service accepts for an exact Fetch path. */
interface ConnectionFetchRoute {
  path: string;
  methods: string[];
  requestBody?: 'buffered' | 'stream';
  fetch(request: Request): Promise<Response> | Response;
}

interface ConnectionService {
  fetch?: { register(route: ConnectionFetchRoute): () => void };
}

interface AgentsLookup {
  get(id: string): { session?: { header?: { cwd?: string } } } | undefined;
}

function typeKey(type: string): string {
  return (type.split('/')[0] ?? '?').toUpperCase() || '?';
}

function objectKey(destination: string, type: string, name: string): string {
  return `${destination}\u0000${typeKey(type)}\u0000${name.toUpperCase()}`;
}

function clip(text: string, max: number): { text: string; truncated: boolean } {
  if (text.length <= max) return { text, truncated: false };
  // Keep the head: the beginning of an ABAP object is the most useful part of
  // a pathological 5 MB include, and the client shows an explicit truncation note.
  return { text: `${text.slice(0, max)}\n… (truncated by the ABAP Workbench)`, truncated: true };
}

function isoNow(): string {
  return new Date().toISOString();
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

/**
 * The Workbench service. One instance per Host process; every `abap-adt`
 * plugin instance attaches one provider, and every session owns its own read
 * history / change ledger here.
 */
export class WorkbenchService implements WorkbenchSink {
  private readonly providers = new Map<string, WorkbenchProvider>();
  private readonly changes = new Map<string, ChangeRecord[]>();
  private readonly reads = new Map<string, ReadRecord[]>();
  private readonly baselines = new Map<string, BaselineRecord>();

  constructor(private readonly ctx: Context) {}

  // ------------------------------------------------------------------ sink

  attach(provider: WorkbenchProvider): () => void {
    this.providers.set(provider.id, provider);
    return () => {
      this.providers.delete(provider.id);
    };
  }

  recordRead(input: WorkbenchReadInput): void {
    const at = input.at ?? isoNow();
    const records = this.reads.get(input.sessionId) ?? [];
    const key = objectKey(input.destination, input.type, input.name);
    const summary: ReadRecord = {
      id: `read:${key}`,
      destination: input.destination,
      type: input.type,
      name: input.name,
      ...(input.uri ? { uri: input.uri } : {}),
      ...(input.description ? { description: input.description } : {}),
      ...(input.totalLines !== undefined ? { totalLines: input.totalLines } : {}),
      at,
    };
    const next = [summary, ...records.filter((record) => record.id !== summary.id)];
    this.reads.set(input.sessionId, next.slice(0, MAX_READS_PER_SESSION));

    // Only a full source is a valid diff base; windowed/method reads refresh the
    // recent-files list but never overwrite the baseline with a partial file.
    if (input.source !== undefined && input.source.length <= MAX_SOURCE_CHARS) {
      this.baselines.set(key, {
        destination: input.destination,
        type: input.type,
        name: input.name,
        ...(input.uri ? { uri: input.uri } : {}),
        source: input.source,
        at,
      });
    }
  }

  baseline(query: { destination: string; type: string; name: string }): string | undefined {
    return this.baselines.get(objectKey(query.destination, query.type, query.name))?.source;
  }

  recordChange(input: WorkbenchChangeInput): void {
    const before = clip(input.before, MAX_SOURCE_CHARS);
    const after = clip(input.after, MAX_SOURCE_CHARS);
    const unified = clip(input.unified, MAX_DIFF_CHARS);
    const note =
      input.note ??
      ([before.truncated ? 'before source clipped' : '', after.truncated ? 'after source clipped' : '', unified.truncated ? 'diff clipped' : '']
        .filter(Boolean)
        .join('; ') || undefined);
    const record: ChangeRecord = {
      ...input,
      before: before.text,
      after: after.text,
      unified: unified.text,
      ...(note ? { note } : {}),
      id: randomUUID(),
      at: isoNow(),
    };
    const list = this.changes.get(input.sessionId) ?? [];
    const next = [record, ...list];
    this.changes.set(input.sessionId, next.slice(0, MAX_CHANGES_PER_SESSION));

    const key = objectKey(input.destination, input.type, input.name);
    if (input.status === 'deleted' || input.after.length === 0) this.baselines.delete(key);
    else if (!after.truncated) {
      // A clipped source must never become the base of the NEXT diff: the
      // baseline has to be the complete server text or nothing at all.
      this.baselines.set(key, {
        destination: input.destination,
        type: input.type,
        name: input.name,
        ...(input.uri ? { uri: input.uri } : {}),
        source: input.after,
        at: record.at,
      });
    }
  }

  // -------------------------------------------------------------- discovery

  private cwdOf(sessionId: string | undefined): string | undefined {
    if (!sessionId) return undefined;
    const agents = this.ctx.get('agents') as AgentsLookup | undefined;
    try {
      return agents?.get(sessionId)?.session?.header?.cwd;
    } catch {
      return undefined;
    }
  }

  private async listDestinations(cwd?: string): Promise<WorkbenchDestination[]> {
    const merged = new Map<string, WorkbenchDestination>();
    for (const provider of this.providers.values()) {
      try {
        for (const destination of await provider.destinations(cwd)) merged.set(destination.name, destination);
      } catch {
        // One broken provider must not hide the destinations of the others.
      }
    }
    return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Try providers in most-recently-attached order. A destination the newest
   * provider does not know is the one case worth retrying on the next provider;
   * a genuine SAP/policy failure surfaces immediately (never quietly against a
   * different system).
   */
  private async call<T>(destination: string | undefined, run: (provider: WorkbenchProvider) => Promise<T>): Promise<T> {
    const providers = [...this.providers.values()].reverse();
    if (providers.length === 0) {
      throw new Error('ABAP Workbench: no ABAP session is attached — open a session created with the ABAP Development preset.');
    }
    let lastError: unknown;
    for (const provider of providers) {
      try {
        return await run(provider);
      } catch (error) {
        lastError = error;
        if (!/Unknown ADT destination|No ADT destination/i.test(messageOf(error))) throw error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error(messageOf(lastError));
  }

  // ------------------------------------------------------------------ reads

  private summaries(sessionId: string | undefined): WorkbenchChangeSummary[] {
    if (!sessionId) return [];
    return (this.changes.get(sessionId) ?? []).map((change) => ({
      id: change.id,
      destination: change.destination,
      type: change.type,
      name: change.name,
      ...(change.uri ? { uri: change.uri } : {}),
      tool: change.tool,
      status: change.status,
      added: change.added,
      removed: change.removed,
      at: change.at,
      ...(change.transport ? { transport: change.transport } : {}),
      ...(change.persisted !== undefined ? { persisted: change.persisted } : {}),
      ...(change.activated !== undefined ? { activated: change.activated } : {}),
      ...(change.note ? { note: change.note } : {}),
    }));
  }

  private readSummaries(sessionId: string | undefined): WorkbenchReadSummary[] {
    if (!sessionId) return [];
    return (this.reads.get(sessionId) ?? []).map((record) => ({
      id: record.id,
      destination: record.destination,
      type: record.type,
      name: record.name,
      ...(record.uri ? { uri: record.uri } : {}),
      ...(record.description ? { description: record.description } : {}),
      ...(record.totalLines !== undefined ? { totalLines: record.totalLines } : {}),
      at: record.at,
    }));
  }

  async bootstrap(sessionId: string | undefined): Promise<{
    available: boolean;
    destinations: WorkbenchDestination[];
    changes: WorkbenchChangeSummary[];
    reads: WorkbenchReadSummary[];
    sessionId?: string;
    generatedAt: string;
  }> {
    const cwd = this.cwdOf(sessionId);
    return {
      available: this.providers.size > 0,
      destinations: await this.listDestinations(cwd),
      changes: this.summaries(sessionId),
      reads: this.readSummaries(sessionId),
      ...(sessionId ? { sessionId } : {}),
      generatedAt: isoNow(),
    };
  }

  // --------------------------------------------------------------- dispatch

  async handle(payload: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    const action = typeof payload.action === 'string' ? payload.action : '';
    const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : undefined;
    const cwd = this.cwdOf(sessionId);
    const destination = typeof payload.destination === 'string' ? payload.destination : undefined;

    switch (action) {
      case 'bootstrap':
        return this.bootstrap(sessionId);

      case 'changes':
        return { changes: this.summaries(sessionId) };

      case 'change': {
        if (!sessionId) throw new Error('change: sessionId is required');
        if (typeof payload.id !== 'string') throw new Error('change: id is required');
        const found = (this.changes.get(sessionId) ?? []).find((change) => change.id === payload.id);
        if (!found) throw new Error(`change: ${payload.id} is not in this session's change ledger`);
        return { change: found };
      }

      case 'read': {
        const request: WorkbenchReadRequest = {
          ...(destination ? { destination } : {}),
          ...(typeof payload.objectUri === 'string' ? { objectUri: payload.objectUri } : {}),
          ...(typeof payload.type === 'string' ? { type: payload.type } : {}),
          ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
          ...(typeof payload.version === 'string' ? { version: payload.version as WorkbenchReadRequest['version'] } : {}),
          ...(cwd ? { cwd } : {}),
          ...(signal ? { signal } : {}),
        };
        const result = await this.call(destination, (provider) => provider.read(request));
        if (sessionId) {
          this.recordRead({
            sessionId,
            destination: result.destination,
            type: result.type,
            name: result.name,
            ...(result.uri ? { uri: result.uri } : {}),
            ...(result.description ? { description: result.description } : {}),
            source: result.source,
            totalLines: result.totalLines,
          });
        }
        return result;
      }

      case 'search': {
        if (typeof payload.query !== 'string' || payload.query.trim().length === 0) throw new Error('search: query is required');
        const request: WorkbenchSearchRequest = {
          ...(destination ? { destination } : {}),
          query: payload.query,
          ...(typeof payload.maxResults === 'number' ? { maxResults: payload.maxResults } : {}),
          ...(cwd ? { cwd } : {}),
          ...(signal ? { signal } : {}),
        };
        return this.call(destination, (provider) => provider.search(request));
      }

      case 'package': {
        if (typeof payload.packageName !== 'string' || payload.packageName.trim().length === 0) {
          throw new Error('package: packageName is required');
        }
        const request: WorkbenchPackageRequest = {
          ...(destination ? { destination } : {}),
          packageName: payload.packageName.trim(),
          ...(typeof payload.objectType === 'string' && payload.objectType.length > 0 ? { objectType: payload.objectType } : {}),
          ...(cwd ? { cwd } : {}),
          ...(signal ? { signal } : {}),
        };
        return this.call(destination, (provider) => provider.packageContent(request));
      }

      case 'packages': {
        const request: WorkbenchPackagesRequest = {
          ...(destination ? { destination } : {}),
          ...(typeof payload.query === 'string' && payload.query.trim().length > 0 ? { query: payload.query.trim() } : {}),
          ...(cwd ? { cwd } : {}),
          ...(signal ? { signal } : {}),
        };
        return this.call(destination, async (provider) => {
          if (!provider.listPackages) return { packages: [], note: 'this ABAP provider does not expose package discovery' };
          return provider.listPackages(request);
        });
      }

      case 'versions': {
        const request: WorkbenchDiffRequest = {
          ...(destination ? { destination } : {}),
          ...(typeof payload.objectUri === 'string' ? { objectUri: payload.objectUri } : {}),
          ...(typeof payload.type === 'string' ? { type: payload.type } : {}),
          ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
          ...(cwd ? { cwd } : {}),
          ...(signal ? { signal } : {}),
        };
        return this.call(destination, async (provider) => {
          if (!provider.versions) throw new Error('versions: this ABAP provider does not expose version history');
          return { versions: await provider.versions(request) };
        });
      }

      case 'diffActive': {
        const request: WorkbenchDiffRequest = {
          ...(destination ? { destination } : {}),
          ...(typeof payload.objectUri === 'string' ? { objectUri: payload.objectUri } : {}),
          ...(typeof payload.type === 'string' ? { type: payload.type } : {}),
          ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
          ...(cwd ? { cwd } : {}),
          ...(signal ? { signal } : {}),
        };
        return this.call(destination, async (provider) => {
          if (!provider.diffVersions) throw new Error('diffActive: this ABAP provider does not expose version comparison');
          return provider.diffVersions(request);
        });
      }

      default:
        throw new Error(`unknown action ${JSON.stringify(action)}`);
    }
  }
}

/** Build the exact Fetch route registered on the authenticated Connection channel. */
export function createRoute(service: WorkbenchService): ConnectionFetchRoute {
  return {
    path: API_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request: Request): Promise<Response> {
      try {
        const payload = (await request.json()) as unknown;
        if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
          return jsonResponse({ ok: false, error: 'request body must be a JSON object' }, 400);
        }
        const data = await service.handle(payload as Record<string, unknown>, request.signal);
        return jsonResponse({ ok: true, data });
      } catch (error) {
        return jsonResponse({ ok: false, error: messageOf(error) });
      }
    },
  };
}

/**
 * Host plugin entry: provide the service the preset adapter attaches to, and
 * mount the browser route once the Connection service is live.
 */
export function apply(ctx: Context): () => void {
  const service = new WorkbenchService(ctx);
  const disposers: Array<() => void> = [];
  disposers.push(ctx.provide('abapWorkbench', service));

  ctx.inject(['connection'], (child) => {
    const connection = child.get('connection') as ConnectionService | undefined;
    if (!connection?.fetch) {
      // A non-Web composition (headless/SDK) has no browser carrier; the
      // service still exists so ABAP sessions can record without failing.
      return;
    }
    child.effect(() => connection.fetch!.register(createRoute(service)), 'abap-workbench: /api route');
  });

  return () => {
    for (const dispose of disposers.reverse()) {
      try {
        dispose();
      } catch {
        // Best-effort teardown: the loader owns diagnostics.
      }
    }
  };
}
