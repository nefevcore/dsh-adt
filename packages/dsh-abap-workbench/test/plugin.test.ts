/**
 * Host plugin assembly: the Workbench row provides `abapWorkbench` to the
 * process and registers its authenticated JSON route on the Connection
 * channel, independent of any ABAP session.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Context } from '@deepseek-ai/cordis';
import { apply, WorkbenchService, type WorkbenchProvider } from '../lib/index.js';

interface RegisteredRoute {
  path: string;
  methods: string[];
  fetch(request: Request): Promise<Response> | Response;
}

function provider(): WorkbenchProvider {
  return {
    id: 'test-provider',
    async destinations() {
      return [{ name: 'demo', mock: true, transport: 'http' }];
    },
    async read() {
      return {
        destination: 'demo',
        uri: '/sap/bc/adt/oo/classes/zcl_demo',
        type: 'CLAS/OC',
        name: 'ZCL_DEMO',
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
    async listPackages() {
      return { packages: [{ name: 'ZPACK_DEMO', description: 'Demo package' }] };
    },
  };
}

test('workbench plugin provides the service and mounts the authenticated /api route', async () => {
  const root = new Context();
  const routes: RegisteredRoute[] = [];
  root.provide('connection', {
    fetch: {
      register(route: RegisteredRoute) {
        routes.push(route);
        return () => undefined;
      },
    },
  });

  const dispose = apply(root);
  try {
    // Cordis resolves the injected connection on the next tick.
    await new Promise((resolve) => setImmediate(resolve));
    const service = root.get('abapWorkbench');
    assert.ok(service instanceof WorkbenchService);
    assert.equal(routes.length, 1);
    assert.equal(routes[0]!.path, '/api/abap-workbench');
    assert.deepEqual(routes[0]!.methods, ['POST']);

    const call = async (payload: Record<string, unknown>): Promise<Record<string, unknown>> => {
      const response = await routes[0]!.fetch(
        new Request('http://127.0.0.1/api/abap-workbench', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      );
      return (await response.json()) as Record<string, unknown>;
    };

    const empty = await call({ action: 'bootstrap', sessionId: 's1' });
    assert.equal(empty.ok, true);
    assert.equal((empty.data as { available: boolean }).available, false);

    (service as WorkbenchService).attach(provider());
    const ready = await call({ action: 'bootstrap', sessionId: 's1' });
    assert.equal((ready.data as { available: boolean }).available, true);
    assert.deepEqual(
      (ready.data as { destinations: Array<{ name: string }> }).destinations.map((entry) => entry.name),
      ['demo'],
    );

    const read = await call({ action: 'read', sessionId: 's1', type: 'CLAS', name: 'ZCL_DEMO' });
    assert.equal(read.ok, true);
    assert.match((read.data as { source: string }).source, /CLASS zcl_demo/);
    const after = await call({ action: 'bootstrap', sessionId: 's1' });
    assert.equal((after.data as { reads: unknown[] }).reads.length, 1, 'a browser read is recorded in the session ledger');

    const packages = await call({ action: 'packages', sessionId: 's1', destination: 'demo' });
    assert.equal(packages.ok, true);
    assert.deepEqual(
      (packages.data as { packages: Array<{ name: string }> }).packages.map((entry) => entry.name),
      ['ZPACK_DEMO'],
    );
  } finally {
    dispose();
  }
});
