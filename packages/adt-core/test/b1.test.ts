import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AdtRegistry } from '../lib/registry.js';
import { LockLedger } from '../lib/locks.js';
import { DebuggerManager } from '../lib/debugger.js';
import { builtinDefaults } from '../lib/config.js';
import { assembleAdtTools } from '../lib/index.js';
import { boStructureOf } from '../lib/tools/read.js';

const exec = { signal: undefined } as never;
const fakeCtx = { get: () => undefined } as never;

let registry: AdtRegistry;
let by: Map<string, { execute: (args: Record<string, unknown>, exec: unknown) => Promise<Record<string, unknown>> }>;

before(async () => {
  registry = await AdtRegistry.create({ ...builtinDefaults(), demo: true, demoPort: 0 });
  const all = assembleAdtTools(
    { registry, ledger: new LockLedger(), debugger: new DebuggerManager(registry) },
    fakeCtx,
  );
  by = new Map(all.map((t) => [t.name, t as never]));
});

after(async () => {
  await registry.dispose();
});

test('boStructureOf parses entities, alias and standard operations', () => {
  const bo = boStructureOf(`managed;
define behavior for ZROOT alias Root
{
  create;
  update;
  delete;
  read;
  lock master;
  authorization master ( instance );
}
define behavior for ZCHILD
{
  read;
}`);
  assert.equal(bo.length, 2);
  assert.equal(bo[0]!.entity, 'ZROOT');
  assert.equal(bo[0]!.alias, 'Root');
  assert.deepEqual(bo[0]!.operations, ['create', 'update', 'delete', 'read', 'lock', 'authorization']);
  assert.deepEqual(bo[1]!.operations, ['read']);
});

test('F12: adt_object_types bindingTypes lists service binding types', async () => {
  const res = await by.get('adt_object_types')!.execute({ bindingTypes: true }, exec);
  assert.equal(res.bindingTypeCount, 3);
  const rows = res.bindingTypes as Array<{ name: string; description?: string; data?: string }>;
  assert.deepEqual(rows.map((r) => r.data), ['INA', 'ODATA V2', 'ODATA V4']);
  assert.equal(rows[1]!.name, 'ODATA');
  assert.equal(rows[1]!.description, '0');
});

test('F11: adt_object_read DDLA reads annotation definition source', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'DDLA', name: 'ABAPCATALOG' }, exec);
  assert.match(String(res.source), /annotation AbapCatalog/);
});

test('F11: DDLA write is refused as read-only', async () => {
  await assert.rejects(
    () => by.get('adt_object_write')!.execute({ type: 'DDLA', name: 'ZTEST_DDLA', description: 'x', packageName: '$TMP' }, exec),
    /read-only/i,
  );
});

test('F9: BDEF boStructure face returns entities and operations', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'BDEF', name: 'ZBDEF_DEMO', part: 'boStructure' }, exec);
  const bo = res.boStructure as Array<{ entity: string; alias?: string; operations: string[] }>;
  assert.equal(bo[0]!.entity, 'ZBDEF_DEMO');
  assert.equal(bo[0]!.alias, 'Demo');
  assert.deepEqual(bo[0]!.operations, ['create', 'update', 'delete', 'read']);
});

test('F9: BDEF validation face posts saved source and reports status', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'BDEF', name: 'ZBDEF_DEMO', part: 'validation' }, exec);
  const v = res.validation as { severity?: string; ok?: boolean };
  assert.equal(v.ok, true);
  assert.equal(v.severity, 'OK');
});

test('dynpro part requires a bridge destination', async () => {
  await assert.rejects(
    () => by.get('adt_object_read')!.execute({ type: 'PROG', name: 'ZPROG_DEMO', part: 'dynpro', screen: '0100' }, exec),
    /not a bridge destination/,
  );
});

test('F13: SRVB read returns service binding document attributes', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'SRVB', name: 'ZSRVB_DEMO' }, exec);
  assert.match(String(res.source), /serviceBinding/);
  assert.equal(res.published, 'false');
  assert.equal(res.allowedAction, 'PUBLISH');
});
