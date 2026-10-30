import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fsOpsTools } from '../lib/tools/fsops.js';

/**
 * Facade rendering regression: `adt_object_read` (the fs_ops verb agents
 * actually call) used to collapse every result to
 *   `adt_object_read PROG → 1234 source line(s) (via owner)`
 * or even `adt_object_read DOMA → ok (via owner)` — the fetched payload never
 * reached the caller, so every read cost a second, windowed call. The facade
 * now renders the source (capped) and the typed metadata fields.
 */

const tools = fsOpsTools({} as never, new Map());
const read = tools.find((tool) => tool.name === 'adt_object_read')!;

const render = (value: Record<string, unknown>): string =>
  read.output
    .render({}, value)
    .map((block) => block.text)
    .join('\n');

test('adt_object_read renders the SOURCE instead of a line count', () => {
  const out = render({
    verb: 'read',
    type: 'PROG/P',
    name: 'ZDEMO',
    uri: '/sap/bc/adt/programs/programs/zdemo',
    source: 'WRITE / 1.\nWRITE / 2.',
    totalLines: 2,
    startLine: 1,
    endLine: 2,
  });
  assert.match(out, /ZDEMO \(PROG\/P\)/);
  assert.match(out, /WRITE \/ 1\./);
  assert.match(out, /WRITE \/ 2\./);
  assert.equal(/source line\(s\)/.test(out), false);
});

test('adt_object_read caps huge sources and says how to page', () => {
  const source = Array.from({ length: 900 }, (_, i) => `* line ${i + 1}`).join('\n');
  const out = render({ verb: 'read', type: 'PROG/P', name: 'ZBIG', source, totalLines: 900 });
  assert.match(out, /showing 400 of 900 line\(s\)/);
  assert.match(out, /startLine\/endLine/);
});

test('adt_object_read renders structured metadata (DOMA)', () => {
  const out = render({
    verb: 'read',
    type: 'DOMA/DT',
    kind: 'DOMA',
    name: 'ZD_DEMO',
    packageName: '$TMP',
    properties: { datatype: 'CHAR', length: '000002' },
    fixedValues: [{ low: '01', description: 'Active' }],
  });
  assert.match(out, /DOMA ZD_DEMO/);
  assert.match(out, /package: \$TMP/);
  assert.match(out, /datatype=CHAR/);
  assert.match(out, /fixedValues \(1\): 01 \(Active\)/);
});

test('adt_object_read renders DTEL labels', () => {
  const out = render({
    verb: 'read',
    type: 'DTEL/DT',
    kind: 'DTEL',
    name: 'ZDE_DEMO',
    properties: { typeKind: 'domain', typeName: 'ZD_DEMO' },
    labels: { shortText: 'Status' },
  });
  assert.match(out, /typeKind=domain/);
  assert.match(out, /shortText="Status"/);
});

test('adt_object_read keeps a visible fallback for non-source results', () => {
  const out = render({ verb: 'read', type: 'DEVC/K', name: 'ZPKG', objects: [] });
  assert.match(out, /adt_object_read DEVC\/K/);
});
