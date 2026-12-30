import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AdtClient, AdtError } from '../lib/index.js';

/**
 * Transient-failure replay (deloitte-kic S4C, 2026-10-30).
 *
 * The SAP ICM / web dispatcher intermittently answered 503 "Service Not
 * Available", a bare `fetch failed`, or an HTML 404 "Service cannot be
 * reached" for perfectly healthy endpoints. Before the replay layer every
 * such hiccup failed the whole tool turn; now:
 *   - 502/503 and the dispatcher's HTML page are retried for ALL verbs (the
 *     request provably never reached an application server); a 504 only for
 *     replayable verbs — the gateway stopped WAITING and the system may have
 *     run the request, so a POST is answered as "outcome unknown" instead of
 *     being resent;
 *   - transport resets are retried for IDEMPOTENT verbs only — a replayed
 *     POST could create the object twice;
 *   - everything else (400/404/406 with an ADT body, …) fails immediately.
 */

const destination = {
  name: 'test',
  url: 'https://sap.example.com:44300/',
  client: '100',
  language: 'EN',
  auth: { type: 'basic' as const, username: '168013', password: 'pw' },
  strictSSL: true,
};

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
}

/**
 * Fetch stand-in: answers the CSRF discovery probe (so writes can run) and
 * delegates every other call to `scenario`, recording method/url/headers.
 */
function fakeFetch(
  scenario: (call: Call, index: number) => Response | Promise<Response>,
): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fn = async (url: string | URL, init?: RequestInit): Promise<Response> => {
    const href = String(url);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (href.includes('/discovery')) {
      return new Response('<?xml version="1.0"?><app:service/>', {
        status: 200,
        headers: { 'content-type': 'application/atomsvc+xml', 'x-csrf-token': 'TESTTOKEN' },
      });
    }
    const call: Call = { url: href, method: String(init?.method ?? 'GET'), headers };
    calls.push(call);
    return scenario(call, calls.length - 1);
  };
  return { fetch: fn as unknown as typeof fetch, calls };
}

const xmlOk = (body = '<ok/>'): Response =>
  new Response(body, { status: 200, headers: { 'content-type': 'application/xml' } });

const unavailable = (): Response => new Response('Service Not Available', { status: 503 });

const dispatcherHtml = (status: number): Response =>
  new Response('<html><head><title>Service cannot be reached</title></head><body>404 Not found</body></html>', {
    status,
    headers: { 'content-type': 'text/html' },
  });

test('GET: a 503 is replayed and the call succeeds', async () => {
  const { fetch, calls } = fakeFetch((_call, index) => (index === 0 ? unavailable() : xmlOk()));
  const client = new AdtClient(destination, fetch);
  const res = await client.request({ path: '/sap/bc/adt/ddic/domains/zd_demo' });
  assert.equal(res.status, 200);
  assert.equal(calls.length, 2, 'exactly one replay');
});

test('GET: replay gives up after the budget and reports the last status', async () => {
  const { fetch, calls } = fakeFetch(() => unavailable());
  const client = new AdtClient(destination, fetch);
  await assert.rejects(() => client.request({ path: '/sap/bc/adt/ddic/domains/zd_demo' }), /HTTP 503/);
  assert.equal(calls.length, 3, 'initial attempt + 2 replays');
});

test('GET: a transport reset ("fetch failed") is replayed', async () => {
  const { fetch, calls } = fakeFetch((_call, index) => {
    if (index < 2) throw new TypeError('fetch failed');
    return xmlOk();
  });
  const client = new AdtClient(destination, fetch);
  const res = await client.request({ path: '/sap/bc/adt/ddic/domains/zd_demo' });
  assert.equal(res.status, 200);
  assert.equal(calls.length, 3);
});

test('POST: a 503 (request never reached the app server) IS replayed', async () => {
  const { fetch, calls } = fakeFetch((_call, index) =>
    index === 0 ? unavailable() : new Response('', { status: 201 }),
  );
  const client = new AdtClient(destination, fetch);
  const res = await client.request({ method: 'POST', path: '/sap/bc/adt/ddic/tables', body: '<x/>' });
  assert.equal(res.status, 201);
  assert.equal(calls.length, 2);
});

test('POST: a transport reset is NOT replayed (could create the object twice)', async () => {
  const { fetch, calls } = fakeFetch(() => {
    throw new TypeError('fetch failed');
  });
  const client = new AdtClient(destination, fetch);
  await assert.rejects(
    () => client.request({ method: 'POST', path: '/sap/bc/adt/ddic/tables', body: '<x/>' }),
    /ADT request failed: fetch failed/,
  );
  assert.equal(calls.length, 1, 'the POST was sent exactly once');
});

test('POST: a 504 is NOT replayed — the gateway stopped waiting, the system may have run it', async () => {
  const { fetch, calls } = fakeFetch(() => new Response('Gateway Timeout', { status: 504 }));
  const client = new AdtClient(destination, fetch);
  await assert.rejects(
    () => client.request({ method: 'POST', path: '/sap/bc/adt/ddic/tables', body: '<x/>' }),
    (error: unknown) => {
      assert.ok(error instanceof AdtError, `expected AdtError, got ${error}`);
      assert.match(error.message, /HTTP 504/);
      assert.match(error.message, /outcome unknown/);
      assert.equal(error.outcomeUnknown, true);
      return true;
    },
  );
  assert.equal(calls.length, 1, 'the POST was sent exactly once');
});

test('GET and PUT: a 504 is replayed (the verb is replayable) and is not an unknown outcome', async () => {
  for (const method of ['GET', 'PUT'] as const) {
    const { fetch, calls } = fakeFetch((_call, index) =>
      index === 0 ? new Response('Gateway Timeout', { status: 504 }) : xmlOk(),
    );
    const client = new AdtClient(destination, fetch);
    const res = await client.request({ method, path: '/sap/bc/adt/ddic/tables/zdemo' });
    assert.equal(res.status, 200, method);
    assert.equal(calls.length, 2, `${method}: exactly one replay`);
  }
});

test('POST: a transport reset is an UNKNOWN outcome (the request may have arrived)', async () => {
  const { fetch } = fakeFetch(() => {
    throw new TypeError('fetch failed');
  });
  const client = new AdtClient(destination, fetch);
  await assert.rejects(
    () => client.request({ method: 'POST', path: '/sap/bc/adt/ddic/tables', body: '<x/>' }),
    (error: unknown) => {
      assert.ok(error instanceof AdtError, `expected AdtError, got ${error}`);
      assert.match(error.message, /ADT request failed: fetch failed/);
      assert.equal(error.outcomeUnknown, true);
      return true;
    },
  );
});

test('a refused answer (HTTP 400) is a KNOWN outcome — nothing to read back', async () => {
  const { fetch, calls } = fakeFetch(
    () => new Response('<exc:exception><message>nope</message></exc:exception>', { status: 400 }),
  );
  const client = new AdtClient(destination, fetch);
  await assert.rejects(
    () => client.request({ method: 'POST', path: '/sap/bc/adt/ddic/tables', body: '<x/>' }),
    (error: unknown) => {
      assert.ok(error instanceof AdtError, `expected AdtError, got ${error}`);
      assert.equal(error.outcomeUnknown, false);
      assert.doesNotMatch(error.message, /outcome unknown/);
      return true;
    },
  );
  assert.equal(calls.length, 1);
});

test('the dispatcher HTML page on 404 is treated as transient, not as "object missing"', async () => {
  const { fetch, calls } = fakeFetch((_call, index) => (index === 0 ? dispatcherHtml(404) : xmlOk()));
  const client = new AdtClient(destination, fetch);
  const res = await client.request({ path: '/sap/bc/adt/ddic/dataelements/zde_demo' });
  assert.equal(res.status, 200);
  assert.equal(calls.length, 2);
});

test('a genuine 404 (ADT XML exception) is NOT retried', async () => {
  const { fetch, calls } = fakeFetch(
    () =>
      new Response(
        '<?xml version="1.0"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><message>Not found</message></exc:exception>',
        { status: 404, headers: { 'content-type': 'application/xml' } },
      ),
  );
  const client = new AdtClient(destination, fetch);
  await assert.rejects(() => client.request({ path: '/sap/bc/adt/ddic/dataelements/zde_demo' }), /HTTP 404/);
  assert.equal(calls.length, 1);
});

test('createTable: the tables collection is asked for its OWN media type (fixes the 406)', async () => {
  const { fetch, calls } = fakeFetch(
    () =>
      new Response(
        '<?xml version="1.0"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><message lang="EN">The message content is not acceptable</message></exc:exception>',
        { status: 406, headers: { 'content-type': 'application/xml' } },
      ),
  );
  const client = new AdtClient(destination, fetch);
  await assert.rejects(() =>
    client.createTable({
      name: 'ZT168013_EMP',
      description: 'Employee table',
      packageName: '$TMP',
      fields: [{ name: 'EMP_ID', type: 'CHAR', length: 10, isKey: true }],
    }),
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.method, 'POST');
  assert.match(calls[0]!.url, /\/sap\/bc\/adt\/ddic\/tables/);
  assert.match(calls[0]!.headers.Accept ?? '', /application\/vnd\.sap\.adt\.tables\.v2\+xml/);
  assert.equal(calls[0]!.headers['Content-Type'], 'application/vnd.sap.adt.tables.v2+xml');
});

test('createTable: a table name with the reserved underscore fails locally, without a round-trip', async () => {
  const { fetch, calls } = fakeFetch(() => xmlOk());
  const client = new AdtClient(destination, fetch);
  await assert.rejects(
    () =>
      client.createTable({
        name: 'ZT_168013_EMP',
        description: 'Employee table',
        packageName: '$TMP',
        fields: [{ name: 'EMP_ID', type: 'CHAR', length: 10, isKey: true }],
      }),
    /underscore at position 3/,
  );
  assert.equal(calls.length, 0, 'nothing was sent to SAP');
});
