import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AdtRegistry } from '../lib/registry.js';
import { LockLedger } from '../lib/locks.js';
import { DebuggerManager } from '../lib/debugger.js';
import { builtinDefaults } from '../lib/config.js';
import { assembleAdtTools } from '../lib/index.js';
import { outlineOf } from '../lib/tools/read.js';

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

test('outlineOf: chained DATA/TYPES and inline declarations with line numbers', () => {
  const src = [
    'CLASS zcl_t DEFINITION PUBLIC.',
    '  PUBLIC SECTION.',
    '    DATA: lv_a TYPE i,',
    '          lv_b TYPE string.',
    '    METHODS m.',
    '  TYPES: BEGIN OF ty_s,',
    '           f1 TYPE i,',
    '         END OF ty_s.',
    'ENDCLASS.',
  ].join('\n');
  const outline = outlineOf(src);
  const names = outline.map((o) => o.name);
  assert.ok(names.includes('zcl_t'));
  assert.ok(names.includes('lv_a'));
  assert.ok(names.includes('lv_b'));
  assert.ok(names.includes('ty_s'));
  assert.ok(!names.includes('f1'));
  assert.equal(outline.find((o) => o.name === 'lv_a')!.line, 3);
});

test('adt_object_read part meta returns object metadata', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'CLAS', name: 'ZCL_DEMO', part: 'meta' }, exec);
  const meta = res.meta as Record<string, string>;
  assert.equal(meta.name, 'ZCL_DEMO');
  assert.equal(res.uri, '/sap/bc/adt/oo/classes/zcl_demo');
});

test('adt_object_read part outline lists symbols', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'CLAS', name: 'ZCL_DEMO', part: 'outline' }, exec);
  const outline = res.outline as Array<{ name: string; kind: string; line: number }>;
  assert.ok(outline.some((o) => o.kind === 'CLASS'));
  assert.ok(outline.every((o) => o.line >= 1));
});

test('adt_object_read version active labels the read', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'CLAS', name: 'ZCL_DEMO', version: 'active' }, exec);
  assert.equal(res.versionLabel, 'active');
  assert.equal(typeof res.source, 'string');
});

test('adt_activate without objects lists inactive objects', async () => {
  const res = await by.get('adt_activate')!.execute({}, exec);
  assert.equal(res.success, true);
  assert.ok(Array.isArray(res.inactive));
});

test('adt_atc_runs variants lists check variants', async () => {
  const res = await by.get('adt_atc_runs')!.execute({ variants: true }, exec);
  assert.equal(res.variantTotal, 2);
  assert.deepEqual((res.variants as Array<{ name: string }>).map((v) => v.name), ['DEFAULT', 'Z_MOCK']);
});

test('adt_object_types DDLS validation reaches the ddl validation endpoint', async () => {
  const res = await by.get('adt_object_types')!.execute(
    { type: 'DDLS', name: 'ZTEST_B0_DDLS', packageName: '$TMP', description: 'test' },
    exec,
  );
  const v = res.validation as { ok: boolean };
  assert.equal(v.ok, true);
});

test('adt_keyword_doc returns title and plain text', async () => {
  const res = await by.get('adt_keyword_doc')!.execute({ query: 'SELECT' }, exec);
  assert.match(String(res.title), /SELECT/);
  assert.match(String(res.text), /keyword documentation for SELECT/);
});

test('adt_object_read part elementInfo position and fullName modes (C1)', async () => {
  const read = by.get('adt_object_read')!;
  const pos = await read.execute(
    { type: 'CLAS', name: 'ZCL_DEMO', part: 'elementInfo', line: 1, column: 1, source: 'CLASS zcl_demo DEFINITION.' },
    exec,
  );
  assert.equal(pos.mode, 'position');
  assert.equal(pos.verb, 'read');
  assert.equal(pos.name, 'IV_A');
  assert.deepEqual(pos.properties, { visibility: 'local', abapType: 'TYPE I' });

  const full = await read.execute({ part: 'elementInfo', fullName: 'SFLIGHT.CARRID' }, exec);
  assert.equal(full.mode, 'fullName');
  assert.equal(full.verb, 'read');
  assert.equal(full.name, 'CARRID');

  // Missing both forms → guidance, never a silent matrix card.
  await assert.rejects(
    () => read.execute({ part: 'elementInfo' }, exec),
    /needs `fullName`.*or `type` \+ `name` \+ `line` \+ `column`/,
  );
});

test('adt_object_read part formatted formats source and reports changed (C2)', async () => {
  const read = by.get('adt_object_read')!;
  const res = await read.execute({ part: 'formatted', source: 'DATA   lv_a\nTYPE   i.' }, exec);
  assert.equal(res.via, 'source');
  assert.equal(res.verb, 'read');
  assert.equal(res.changed, true);
  assert.equal(res.source, 'DATA lv_a TYPE i.\n');

  const obj = await read.execute({ type: 'CLAS', name: 'ZCL_DEMO', part: 'formatted' }, exec);
  assert.equal(obj.via, 'object');
  assert.equal(obj.name, 'ZCL_DEMO');
  assert.equal(typeof obj.source, 'string');

  await assert.rejects(
    () => read.execute({ part: 'formatted' }, exec),
    /needs `source`.*or `type` \+ `name`/,
  );
});

test('adt_call GET escape hatch refuses controlled paths', async () => {
  const ok = await by.get('adt_call')!.execute({ path: '/sap/bc/adt/core/discovery' }, exec);
  assert.equal(ok.status, 200);
  await assert.rejects(
    () => by.get('adt_call')!.execute({ path: '/sap/bc/adt/datapreview/ddic/t000' }, exec),
    /controlled/,
  );
  await assert.rejects(
    () => by.get('adt_call')!.execute({ path: 'https://evil.example/x' }, exec),
    /must start with/,
  );
});
