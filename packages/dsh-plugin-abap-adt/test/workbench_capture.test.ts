/**
 * Workbench capture bridge: an adt_* edit is bracketed by source reads and
 * recorded as a before/after diff against the live destination registry. The
 * bridge must stay completely inert when the Workbench bundle is not present.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { AdtRegistry, builtinDefaults } from '@nefevcore/abap-adt-core';
import { apply } from '../lib/index.js';
import { buildSourceDiff, createWorkbenchIntegration } from '../lib/workbench.js';

interface CapturedRead {
  destination: string;
  type: string;
  name: string;
  source?: string;
}

interface CapturedChange {
  sessionId: string;
  destination: string;
  type: string;
  name: string;
  tool: string;
  status: string;
  before: string;
  after: string;
  unified: string;
  added: number;
  removed: number;
}

function fakeContext(sink: unknown): Context {
  return {
    get: (name: string) => (name === 'abapWorkbench' ? sink : undefined),
  } as unknown as Context;
}

function fakeSink(): {
  sink: Record<string, unknown>;
  reads: CapturedRead[];
  changes: CapturedChange[];
  attached: boolean;
} {
  const reads: CapturedRead[] = [];
  const changes: CapturedChange[] = [];
  const state = { attached: false };
  const sink = {
    attach(provider: { id: string }) {
      state.attached = true;
      assert.equal(typeof provider.id, 'string');
      return () => {
        state.attached = false;
      };
    },
    recordRead(input: CapturedRead) {
      reads.push(input);
    },
    baseline() {
      return undefined;
    },
    recordChange(input: CapturedChange) {
      changes.push(input);
    },
  };
  return {
    sink,
    reads,
    changes,
    get attached() {
      return state.attached;
    },
  };
}

/** A cwd without `.dsh-abap-adt/destinations.yaml`, so the demo default applies. */
const WORK_DIR = mkdtempSync(join(tmpdir(), 'abap-adt-workbench-capture-'));
const exec = {
  signal: undefined,
  agent: { session: { header: { id: 'session-capture-test', cwd: WORK_DIR } } },
} as never;

test('workbench diff helper: creation and deletion have no phantom empty-line change', () => {
  const created = buildSourceDiff('', 'CLASS zcl_new DEFINITION.\nENDCLASS.\n');
  assert.equal(created.added, 2);
  assert.equal(created.removed, 0);
  assert.match(created.unified, /^@@ -0,0 \+1,2 @@/);
  assert.equal(created.unified.split('\n').some((line) => line.startsWith('-')), false, 'no deletion line for a creation');

  const deleted = buildSourceDiff('CLASS zcl_old DEFINITION.\nENDCLASS.\n', '');
  assert.equal(deleted.added, 0);
  assert.equal(deleted.removed, 2);
  assert.match(deleted.unified, /^@@ -1,2 \+0,0 @@/);
  assert.equal(deleted.unified.split('\n').some((line) => line.startsWith('+')), false, 'no addition line for a deletion');
});

test('workbench bridge is disabled (and never touches the tool result) without the service', async () => {
  const registry = await AdtRegistry.create({ ...builtinDefaults(), demo: true, demoPort: 0 });
  try {
    const integration = createWorkbenchIntegration({ ctx: fakeContext(undefined), registry });
    assert.equal(integration.enabled, false);
    const value = await integration.wrap('adt_object_edit', { type: 'CLAS', name: 'ZCL_DEMO' }, exec, async () => ({ updated: true }));
    assert.deepEqual(value, { updated: true });
    integration.dispose();
  } finally {
    await registry.dispose();
  }
});

test('workbench bridge records a read and a precise edit diff with the tool name', async () => {
  const registry = await AdtRegistry.create({ ...builtinDefaults(), demo: true, demoPort: 0 });
  const harness = fakeSink();
  const integration = createWorkbenchIntegration({ ctx: fakeContext(harness.sink), registry });
  try {
    assert.equal(integration.enabled, true);
    assert.equal(harness.attached, true);

    const entry = await registry.require(undefined, WORK_DIR);
    const uri = '/sap/bc/adt/oo/classes/zcl_demo';
    const before = (await entry.client.readSource(uri)).source;

    // Record the system read that a later adt_object_edit would base itself on.
    const readResult = {
      source: before,
      type: 'CLAS/OC',
      name: 'ZCL_DEMO',
      uri,
      startLine: 1,
      endLine: before.split('\n').length,
      totalLines: before.split('\n').length,
      description: 'Demo class with unit tests',
    };
    await integration.wrap('adt_object_read', { type: 'CLAS', name: 'ZCL_DEMO' }, exec, async () => readResult);
    assert.equal(harness.reads.length, 1);
    assert.equal(harness.reads[0]?.destination, entry.config.name);
    assert.equal(harness.reads[0]?.source, before);

    // An edit bracket: the run performs the real write; the bridge reads the
    // source before and after and records the change.
    const after = before.replace('METHOD add.', 'METHOD add.\n    " captured by the Workbench');
    await integration.wrap('adt_object_edit', { type: 'CLAS', name: 'ZCL_DEMO' }, exec, async () => {
      const { handle } = await entry.client.lock(uri);
      try {
        await entry.client.writeSource(uri, after, { lockHandle: handle });
      } finally {
        await entry.client.unlock(uri, handle);
      }
      return { updated: true, transport: 'S4HK900001', persisted: true };
    });

    assert.equal(harness.changes.length, 1);
    const change = harness.changes[0]!;
    assert.equal(change.sessionId, 'session-capture-test');
    assert.equal(change.destination, entry.config.name);
    assert.equal(change.type, 'CLAS/OC');
    assert.equal(change.name, 'ZCL_DEMO');
    assert.equal(change.tool, 'adt_object_edit');
    assert.equal(change.status, 'modified');
    assert.equal(change.before, before);
    assert.equal(change.after, after);
    assert.match(change.unified, /captured by the Workbench/);
    assert.equal(change.added, 1);
    assert.equal(change.removed, 0);
  } finally {
    integration.dispose();
    await registry.dispose();
  }
});

test('plugin apply waits for a Workbench service that loads after the preset mount', async () => {
  let attached = 0;
  let detached = 0;
  let provider: { id?: string } | undefined;
  const sink = {
    attach(value: { id?: string }) {
      attached += 1;
      provider = value;
      return () => {
        detached += 1;
      };
    },
    recordRead() {},
    baseline() {
      return undefined;
    },
    recordChange() {},
  };
  let injectCallback: ((child: unknown) => void) | undefined;
  const registered: string[] = [];
  const ctx = {
    fiber: { state: 0 },
    tools: {
      register(tool: { name: string }) {
        registered.push(tool.name);
        return () => undefined;
      },
    },
    on() {
      return () => undefined;
    },
    // The profile bundle has not loaded yet at preset-mount time.
    get() {
      return undefined;
    },
    inject(_deps: string[], callback: (child: unknown) => void) {
      injectCallback = callback;
      return () => undefined;
    },
  } as never;
  const config = { ...builtinDefaults(), demo: false };
  const ref = { get: () => config } as never;

  const dispose = await apply(ctx, ref);
  try {
    assert.ok(registered.includes('adt_object_read'), 'the toolset still registers');
    assert.equal(attached, 0, 'no service yet: nothing to attach to');
    assert.ok(injectCallback, 'the bridge registered a dependency injection');
    injectCallback!({ get: (name: string) => (name === 'abapWorkbench' ? sink : undefined) });
    assert.equal(attached, 1, 'the provider attaches when the service appears');
    assert.ok(provider);
  } finally {
    await dispose();
  }
  assert.equal(detached, 1, 'unloading the plugin detaches its provider');
});
