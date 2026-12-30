/**
 * Workbench host-store contract: session-scoped read/change ledgers, the
 * baseline that makes before/after diffs trustworthy, provider destination
 * merging, and the authenticated JSON route shape.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Context } from '@deepseek-ai/cordis';
import { createRoute, WorkbenchService, type WorkbenchProvider } from '../lib/index.js';

function makeService(): WorkbenchService {
  // The service only reads `agents` from the context; a minimal fake is enough
  // for store/route tests (no agent frame in this unit).
  const ctx = { get: () => undefined } as unknown as Context;
  return new WorkbenchService(ctx);
}

function provider(overrides: Partial<WorkbenchProvider> = {}): WorkbenchProvider {
  return {
    id: 'p1',
    async destinations() {
      return [
        { name: 'dev100', mock: true, transport: 'http' },
        { name: 'qas200', transport: 'bridge' },
      ];
    },
    async read(request) {
      return {
        destination: request.destination ?? 'dev100',
        uri: request.objectUri ?? '/sap/bc/adt/oo/classes/zcl_demo',
        type: request.type ?? 'CLAS/OC',
        name: request.name ?? 'ZCL_DEMO',
        source: 'CLASS zcl_demo DEFINITION.\nENDCLASS.\n',
        totalLines: 2,
      };
    },
    async search() {
      return { objects: [] };
    },
    async packageContent() {
      return { objects: [] };
    },
    ...overrides,
  };
}

test('workbench: provider attach/detach flips bootstrap availability', async () => {
  const service = makeService();
  const initial = await service.bootstrap('s1');
  assert.equal(initial.available, false);
  assert.deepEqual(initial.destinations, []);

  const detach = service.attach(provider());
  const attached = await service.bootstrap('s1');
  assert.equal(attached.available, true);
  assert.deepEqual(
    attached.destinations.map((destination) => destination.name),
    ['dev100', 'qas200'],
  );

  detach();
  assert.equal((await service.bootstrap('s1')).available, false);
});

test('workbench: read records a baseline and recent-file row; windowed reads keep the baseline', async () => {
  const service = makeService();
  service.attach(provider());
  service.recordRead({
    sessionId: 's1',
    destination: 'dev100',
    type: 'CLAS/OC',
    name: 'ZCL_DEMO',
    uri: '/sap/bc/adt/oo/classes/zcl_demo',
    source: 'FULL SOURCE',
    totalLines: 10,
  });
  assert.equal(service.baseline({ destination: 'dev100', type: 'CLAS', name: 'zcl_demo' }), 'FULL SOURCE');
  const bootstrap = await service.bootstrap('s1');
  assert.equal(bootstrap.reads.length, 1);
  assert.equal(bootstrap.reads[0]?.name, 'ZCL_DEMO');

  // A partial read refreshes the recent row but must not become the diff base.
  service.recordRead({
    sessionId: 's1',
    destination: 'dev100',
    type: 'CLAS/OC',
    name: 'ZCL_DEMO',
    totalLines: 10,
  });
  assert.equal(service.baseline({ destination: 'dev100', type: 'CLAS/OC', name: 'ZCL_DEMO' }), 'FULL SOURCE');
});

test('workbench: change ledger stores a summary and the full diff; deletion clears the baseline', async () => {
  const service = makeService();
  service.attach(provider());
  service.recordRead({
    sessionId: 's1',
    destination: 'dev100',
    type: 'CLAS/OC',
    name: 'ZCL_DEMO',
    source: 'OLD',
  });
  service.recordChange({
    sessionId: 's1',
    destination: 'dev100',
    type: 'CLAS/OC',
    name: 'ZCL_DEMO',
    uri: '/sap/bc/adt/oo/classes/zcl_demo',
    tool: 'adt_object_edit',
    status: 'modified',
    before: 'OLD',
    after: 'NEW',
    unified: '@@ -1,1 +1,1 @@\n-OLD\n+NEW\n',
    added: 1,
    removed: 1,
    transport: 'S4HK900001',
  });
  const bootstrap = await service.bootstrap('s1');
  assert.equal(bootstrap.changes.length, 1);
  assert.equal('before' in bootstrap.changes[0]!, false, 'summary must not carry the full source');
  assert.equal(bootstrap.changes[0]?.transport, 'S4HK900001');
  assert.equal(service.baseline({ destination: 'dev100', type: 'CLAS', name: 'ZCL_DEMO' }), 'NEW');

  const detail = (await service.handle({ action: 'change', sessionId: 's1', id: bootstrap.changes[0]!.id })) as {
    change: { before: string; after: string; unified: string };
  };
  assert.equal(detail.change.before, 'OLD');
  assert.equal(detail.change.after, 'NEW');

  service.recordChange({
    sessionId: 's1',
    destination: 'dev100',
    type: 'CLAS/OC',
    name: 'ZCL_DEMO',
    tool: 'adt_object_delete',
    status: 'deleted',
    before: 'NEW',
    after: '',
    unified: '@@ -1,1 +0,0 @@\n-NEW\n',
    added: 0,
    removed: 1,
  });
  assert.equal(service.baseline({ destination: 'dev100', type: 'CLAS/OC', name: 'ZCL_DEMO' }), undefined);
  assert.deepEqual((await service.bootstrap('s1')).changes.map((change) => change.status), ['deleted', 'modified']);
});

test('workbench: sessions are isolated', async () => {
  const service = makeService();
  service.attach(provider());
  service.recordChange({
    sessionId: 's1',
    destination: 'dev100',
    type: 'PROG/P',
    name: 'ZREPORT',
    tool: 'adt_object_write',
    status: 'created',
    before: '',
    after: 'WRITE 1.',
    unified: '@@ -0,0 +1,1 @@\n+WRITE 1.\n',
    added: 1,
    removed: 0,
  });
  assert.equal((await service.bootstrap('s1')).changes.length, 1);
  assert.equal((await service.bootstrap('s2')).changes.length, 0);
});

test('workbench route: bootstrap and change round-trip as JSON; unknown action is a typed failure', async () => {
  const service = makeService();
  service.attach(provider());
  service.recordChange({
    sessionId: 's1',
    destination: 'dev100',
    type: 'CLAS/OC',
    name: 'ZCL_DEMO',
    tool: 'adt_object_edit',
    status: 'modified',
    before: 'A',
    after: 'B',
    unified: '@@ -1 +1 @@\n-A\n+B\n',
    added: 1,
    removed: 1,
  });
  const route = createRoute(service);
  const call = async (payload: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const response = await route.fetch(
      new Request('http://127.0.0.1/api/abap-workbench', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    );
    return (await response.json()) as Record<string, unknown>;
  };

  const bootstrap = await call({ action: 'bootstrap', sessionId: 's1' });
  assert.equal(bootstrap.ok, true);
  const data = bootstrap.data as { changes: Array<{ id: string }> };
  assert.equal(data.changes.length, 1);

  const detail = await call({ action: 'change', sessionId: 's1', id: data.changes[0]!.id });
  assert.equal(detail.ok, true);

  const failure = await call({ action: 'nope', sessionId: 's1' });
  assert.equal(failure.ok, false);
  assert.match(String(failure.error), /unknown action/);

  const bad = await route.fetch(
    new Request('http://127.0.0.1/api/abap-workbench', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '[]',
    }),
  );
  const badBody = (await bad.json()) as Record<string, unknown>;
  assert.equal(badBody.ok, false);
});
