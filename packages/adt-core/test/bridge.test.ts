import { test } from 'node:test';
import assert from 'node:assert/strict';
import { get as httpGet, request as httpRequest } from 'node:http';
import type { RfcClientFactory, RfcClientLike, BridgeConnParams } from '../lib/bridge.js';
import { BridgeManager } from '../lib/bridge.js';
import { resolveTransport, validateDestinationTransport, bridgeOf, type BridgeConfig } from '../lib/config.js';

// ---------------------------------------------------------------------------
// Decision matrix (plan §3.2)
// ---------------------------------------------------------------------------

test('resolveTransport: schemastery-minted empty bridge {} behaves like no bridge', () => {
  assert.deepEqual(resolveTransport({ url: 'https://sap.example.com', bridge: {} as BridgeConfig }), {
    kind: 'http',
    url: 'https://sap.example.com',
  });
  assert.equal(bridgeOf({ bridge: {} as BridgeConfig }), undefined);
  validateDestinationTransport({ name: 'x', url: 'https://x', bridge: {} as BridgeConfig });
});

test('resolveTransport: url without bridge → http', () => {
  assert.deepEqual(resolveTransport({ url: 'https://sap.example.com' }), {
    kind: 'http',
    url: 'https://sap.example.com',
  });
});

test('resolveTransport: bridge.url present → external (bridge.url wins over top-level url)', () => {
  assert.deepEqual(
    resolveTransport({ url: 'https://ignored', bridge: { url: 'http://127.0.0.1:8410' } as BridgeConfig }),
    { kind: 'external', url: 'http://127.0.0.1:8410' },
  );
});

test('resolveTransport: bridge without url → managed', () => {
  assert.deepEqual(
    resolveTransport({ bridge: { ashost: '192.168.2.25', sysnr: '00' } as BridgeConfig }),
    { kind: 'managed' },
  );
});

test('resolveTransport: mode external without url is a config error', () => {
  assert.throws(
    () => resolveTransport({ bridge: { mode: 'external', ashost: 'h' } as BridgeConfig }),
    /external but bridge\.url is missing/,
  );
});

test('validateDestinationTransport: neither url nor bridge → error', () => {
  assert.throws(() => validateDestinationTransport({ name: 'x' }), /no url and no bridge/);
});

test('validateDestinationTransport: managed without ashost → error', () => {
  assert.throws(
    () => validateDestinationTransport({ name: 'x', bridge: { sysnr: '00' } as BridgeConfig }),
    /bridge\.ashost is missing/,
  );
});

test('validateDestinationTransport: managed with ashost passes', () => {
  validateDestinationTransport({ name: 'x', bridge: { ashost: 'a', sysnr: '00' } as BridgeConfig });
});

// ---------------------------------------------------------------------------
// BridgeManager with a fake RFC layer
// ---------------------------------------------------------------------------

interface CapturedCall {
  fm: string;
  params: Record<string, unknown>;
}

function fakeClientFactory(calls: CapturedCall[], response: () => Record<string, unknown>): RfcClientFactory {
  return (): RfcClientLike => ({
    open(callback) {
      callback();
    },
    async ping() {},
    async call(fmName, params) {
      calls.push({ fm: fmName, params });
      return response();
    },
    async close() {},
  });
}

const okDiscovery = () => ({
  RESPONSE: {
    STATUS_LINE: { STATUS_CODE: '200', REASON_PHRASE: 'OK' },
    HEADER_FIELDS: [
      { NAME: 'content-type', VALUE: 'application/xml' },
      { NAME: 'content-length', VALUE: '999' },
    ],
    MESSAGE_BODY: Buffer.from('<app:service/>'),
  },
});

const conn = (over: Partial<BridgeConnParams> = {}): BridgeConnParams => ({
  ashost: '192.0.2.10',
  sysnr: '00',
  client: '100',
  user: 'TESTUSER',
  passwd: 'secret',
  lang: 'EN',
  ...over,
});

test('BridgeManager: managed ensure accepts saprouter via the local loopback proxy', async () => {
  const manager = new BridgeManager({ clientFactory: fakeClientFactory([], okDiscovery) });
  const handle = await manager.ensure('d01', { ashost: 'h', saprouter: '/H/r/S/3299' } as BridgeConfig, conn());
  assert.equal(handle.name, 'd01');
  await manager.dispose();
});

test('BridgeManager: callFm refuses non-whitelisted FMs (never Z_ADT_ABAP_RUN)', async () => {
  const manager = new BridgeManager({ clientFactory: fakeClientFactory([], okDiscovery) });
  await assert.rejects(
    () => manager.callFm('d01', 'Z_ADT_ABAP_RUN', { IV_SOURCE: 'x' }),
    /not on the whitelist/,
  );
  await manager.dispose();
});

test('BridgeManager: listener serves GET via SADT_REST_RFC_ENDPOINT round-trip', async () => {
  const calls: CapturedCall[] = [];
  const manager = new BridgeManager({ clientFactory: fakeClientFactory(calls, okDiscovery) });
  try {
    const handle = await manager.ensure('d01', { ashost: '192.0.2.10', sysnr: '00' } as BridgeConfig, conn());
    assert.match(handle.url, /^http:\/\/127\.0\.0\.1:\d+$/);

    const res = await new Promise<{ status: number; headers: Record<string, string | string[]>; body: string }>(
      (resolve, reject) => {
        const req = httpRequest(
          `${handle.url}/sap/bc/adt/discovery`,
          { method: 'GET', headers: { accept: 'application/xml' } },
          (msg) => {
            const chunks: Buffer[] = [];
            msg.on('data', (c: Buffer) => chunks.push(c));
            msg.on('end', () =>
              resolve({
                status: msg.statusCode ?? 0,
                headers: msg.headers,
                body: Buffer.concat(chunks).toString('utf8'),
              }),
            );
          },
        );
        req.on('error', reject);
        req.end();
      },
    );
    assert.equal(res.status, 200);
    assert.equal(res.body, '<app:service/>');
    assert.equal(res.headers['content-type'], 'application/xml');

    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.fm, 'SADT_REST_RFC_ENDPOINT');
    const request = calls[0]!.params.REQUEST as Record<string, unknown>;
    const requestLine = request.REQUEST_LINE as Record<string, string>;
    assert.equal(requestLine.METHOD, 'GET');
    assert.equal(requestLine.URI, '/sap/bc/adt/discovery');
    const headers = request.HEADER_FIELDS as Array<{ NAME: string; VALUE: string }>;
    assert.ok(headers.some((h) => h.NAME === 'accept' && h.VALUE === 'application/xml'));
  } finally {
    await manager.dispose();
  }
  assert.equal(manager.status('d01'), undefined);
});

test('BridgeManager: HEAD is sent as GET to the FM and answered without body', async () => {
  const calls: CapturedCall[] = [];
  const manager = new BridgeManager({ clientFactory: fakeClientFactory(calls, okDiscovery) });
  const handle = await manager.ensure('d01', { ashost: 'a' } as BridgeConfig, conn());
  const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = httpRequest(`${handle.url}/x`, { method: 'HEAD' }, (msg) => {
      const chunks: Buffer[] = [];
      msg.on('data', (c: Buffer) => chunks.push(c));
      msg.on('end', () => resolve({ status: msg.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal(res.status, 200);
  assert.equal(res.body, '');
  const requestLine = (calls[0]!.params.REQUEST as Record<string, unknown>).REQUEST_LINE as Record<string, string>;
  assert.equal(requestLine.METHOD, 'GET');
  await manager.dispose();
});

test('BridgeManager: x-csrf-token fetch is answered with a synthesized token', async () => {
  const calls: CapturedCall[] = [];
  const manager = new BridgeManager({ clientFactory: fakeClientFactory(calls, okDiscovery) });
  const handle = await manager.ensure('d01', { ashost: 'a' } as BridgeConfig, conn());
  const token = await new Promise<string | undefined>((resolve, reject) => {
    const req = httpRequest(
      `${handle.url}/x`,
      { method: 'GET', headers: { 'x-csrf-token': 'fetch' } },
      (msg) => resolve(msg.headers['x-csrf-token']),
    );
    req.on('error', reject);
    req.end();
  });
  assert.ok(typeof token === 'string' && token.length > 10, 'synthesized csrf token');
  await manager.dispose();
});

test('BridgeManager: ensure reuses by name; changed identity re-creates (new port)', async () => {
  const manager = new BridgeManager({ clientFactory: fakeClientFactory([], okDiscovery) });
  const first = await manager.ensure('d01', { ashost: 'a' } as BridgeConfig, conn());
  const same = await manager.ensure('d01', { ashost: 'a' } as BridgeConfig, conn());
  assert.equal(same.port, first.port);
  const changed = await manager.ensure('d01', { ashost: 'a' } as BridgeConfig, conn({ passwd: 'other' }));
  assert.notEqual(changed.port, first.port);
  await manager.dispose();
});

test('BridgeManager: prune stops non-kept destinations', async () => {
  const manager = new BridgeManager({ clientFactory: fakeClientFactory([], okDiscovery) });
  const a = await manager.ensure('a', { ashost: 'a' } as BridgeConfig, conn());
  const b = await manager.ensure('b', { ashost: 'b' } as BridgeConfig, conn({ ashost: '192.0.2.11' }));
  await manager.prune(new Set(['a']));
  assert.equal(manager.status('a')?.port, a.port);
  assert.equal(manager.status('b'), undefined);
  await manager.dispose();
});

test('BridgeManager: RFC error surfaces as 502 with [BRIDGE] prefix', async () => {
  const failing: RfcClientFactory = () => ({
    open(callback) {
      callback();
    },
    async ping() {},
    async call() {
      throw new Error('RFC_COMMUNICATION_FAILURE');
    },
    async close() {},
  });
  const manager = new BridgeManager({ clientFactory: failing });
  const handle = await manager.ensure('d01', { ashost: 'a' } as BridgeConfig, conn());
  const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
    httpGet(`${handle.url}/x`, (msg) => {
      const chunks: Buffer[] = [];
      msg.on('data', (c: Buffer) => chunks.push(c));
      msg.on('end', () => resolve({ status: msg.statusCode ?? 0, body: Buffer.concat(chunks).toString() }));
    }).on('error', reject);
  });
  assert.equal(res.status, 502);
  assert.match(res.body, /\[BRIDGE\]/);
  await manager.dispose();
});
