import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolvePackageName } from '../lib/resolve.js';

/**
 * Package resolution for the edit/activate policy gate.
 *
 * Real-system regression (deloitte-kic S4C, 2026-10-30): the gate resolved the
 * package through the repository SEARCH only. One 503 on that search turned
 * into a hard "[POLICY] cannot determine the package of …" denial that blocked
 * every follow-up write — even though the object's own metadata carried the
 * package. Now: search (retried) → object metadata → caller hint.
 */

const ref = { uri: '/sap/bc/adt/ddic/domains/zd_168013_status', type: 'DOMA/DT', name: 'ZD_168013_STATUS' };

const metadataClient = (packageName: string) => ({
  searchObjects: async () => {
    throw new Error('ADT GET /sap/bc/adt/repository/informationsystem/search -> HTTP 503');
  },
  request: async () => ({
    status: 200,
    headers: new Headers(),
    text:
      '<doma:domain adtcore:name="ZD_168013_STATUS"><adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/%24tmp" ' +
      `adtcore:type="DEVC/K" adtcore:name="${packageName}"/></doma:domain>`,
  }),
});

test('resolvePackageName: an exact search hit wins (backend fact)', async () => {
  const client = {
    searchObjects: async () => [{ objectName: 'ZD_168013_STATUS', packageName: '$TMP' }],
    request: async () => {
      throw new Error('the metadata probe must not run when the search answered');
    },
  };
  assert.equal(await resolvePackageName(client as never, ref), '$TMP');
});

test('resolvePackageName: a flaky search retries, then the object metadata provides the package', async () => {
  let searches = 0;
  const client = metadataClient('$TMP') as Record<string, unknown> & { searchObjects: () => Promise<never> };
  const failingSearch = async (): Promise<never> => {
    searches += 1;
    throw new Error('HTTP 503');
  };
  client.searchObjects = failingSearch;
  assert.equal(await resolvePackageName(client as never, ref), '$TMP');
  assert.equal(searches, 3, 'search is attempted three times before falling back');
});

test('resolvePackageName: a search that answers WITHOUT a package still falls through to metadata', async () => {
  const client = metadataClient('$TMP') as Record<string, unknown> & { searchObjects: () => Promise<unknown[]> };
  client.searchObjects = async () => [{ objectName: 'ZD_168013_STATUS' }];
  assert.equal(await resolvePackageName(client as never, ref), '$TMP');
});

test('resolvePackageName: the caller hint is the last resort, never an override', async () => {
  const client = {
    searchObjects: async () => [{ objectName: 'ZD_168013_STATUS', packageName: 'ZREAL_PKG' }],
    request: async () => ({ status: 404, headers: new Headers(), text: '' }),
  };
  assert.equal(await resolvePackageName(client as never, ref, '$TMP'), 'ZREAL_PKG');
});

test('resolvePackageName: undefined when neither backend path nor hint yields one (gate fails closed)', async () => {
  const client = {
    searchObjects: async () => {
      throw new Error('HTTP 503');
    },
    request: async () => {
      throw new Error('HTTP 503');
    },
  };
  assert.equal(await resolvePackageName(client as never, ref), undefined);
});
