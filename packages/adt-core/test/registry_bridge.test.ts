import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AdtRegistry } from '../lib/registry.js';
import { BridgeManager, type RfcClientFactory } from '../lib/bridge.js';
import { assertTransportCanActivate, assertTransportDebugger, TRANSPORT_ACTIVATE_UNSUPPORTED } from '../lib/tools/common.js';
import { AdtError } from '@nefevcore/abap-adt-protocol';
import type { RegistryDestination } from '../lib/registry.js';

const okDiscovery: RfcClientFactory = () => ({
  open(callback) {
    callback();
  },
  async ping() {},
  async call() {
    return {
      RESPONSE: {
        STATUS_LINE: { STATUS_CODE: '200', REASON_PHRASE: 'OK' },
        HEADER_FIELDS: [{ NAME: 'content-type', VALUE: 'application/xml' }],
        MESSAGE_BODY: Buffer.from('<app:service/>'),
      },
    };
  },
  async close() {},
});

async function newRegistry(bridgeManager?: BridgeManager) {
  return AdtRegistry.create(
    {
      demo: false,
      demoPort: 0,
      defaultDestination: 'd01',
      destinations: [
        {
          name: 'd01',
          username: 'TESTUSER',
          password: 'pw',
          client: '100',
          bridge: { ashost: '192.0.2.10', sysnr: '00' },
        } as never,
      ],
    },
    { bridgeManager: bridgeManager ?? new BridgeManager({ clientFactory: okDiscovery }) },
  );
}

test('registry: managed bridge destination resolves to a loopback bridge URL and transport bridge', async () => {
  const registry = await newRegistry();
  try {
    const entry = await registry.require('d01');
    assert.equal(entry.transport, 'bridge');
    assert.match(entry.config.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.deepEqual(entry.capabilities, { activate: false, debugger: false, asyncRuns: 'unknown' });
  } finally {
    await registry.dispose();
  }
});

test('registry: same bridge destination reuses its entry (port stable across require calls)', async () => {
  const registry = await newRegistry();
  try {
    const first = await registry.require('d01');
    const second = await registry.require('d01');
    assert.equal(second.config.url, first.config.url);
  } finally {
    await registry.dispose();
  }
});

test('registry: reload without the destination stops its bridge listener', async () => {
  const manager = new BridgeManager({ clientFactory: okDiscovery });
  const registry = await newRegistry(manager);
  try {
    assert.ok(manager.status('d01'));
    await registry.reload({
      demo: false,
      demoPort: 0,
      defaultDestination: 'demo',
      destinations: [],
    });
    assert.equal(manager.status('d01'), undefined);
  } finally {
    await registry.dispose();
  }
});

test('registry: demo destination stays transport http with full capabilities', async () => {
  const registry = await AdtRegistry.create({ demo: true, demoPort: 0, defaultDestination: 'demo', destinations: [] });
  try {
    const demo = await registry.require('demo');
    assert.equal(demo.transport, 'http');
    assert.deepEqual(demo.capabilities, { activate: true, debugger: true, asyncRuns: true });
  } finally {
    await registry.dispose();
  }
});

// ---------------------------------------------------------------------------
// Transport capability gates (plan §4.6)
// ---------------------------------------------------------------------------

const bridgeEntry = {
  transport: 'bridge',
  capabilities: { activate: false, debugger: false, asyncRuns: 'unknown' },
} as unknown as RegistryDestination;

const httpEntry = {
  transport: 'http',
  capabilities: { activate: true, debugger: true, asyncRuns: true },
} as unknown as RegistryDestination;

test('transport gate: adt_activate path hard-fails on bridge with [TRANSPORT]', () => {
  assert.throws(() => assertTransportCanActivate(bridgeEntry), (error: unknown) => {
    assert.ok(error instanceof AdtError);
    assert.match(error.message, /^\[TRANSPORT\]/);
    assert.ok(error.message.includes('inactive'));
    return true;
  });
});

test('transport gate: http destination activates unchanged', () => {
  assertTransportCanActivate(httpEntry);
});

test('transport gate: debugger hard-fails on bridge', () => {
  assert.throws(() => assertTransportDebugger(bridgeEntry), /\[TRANSPORT\].*调试器/);
  assertTransportDebugger(httpEntry);
});

test('transport gate: message names the structural cause', () => {
  assert.ok(TRANSPORT_ACTIVATE_UNSUPPORTED.includes('SADT_REST_RFC_ENDPOINT'));
});
