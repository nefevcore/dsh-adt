import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStructure, patchStructureXml } from '../lib/index.js';

/**
 * Structured-metadata patching against REAL backend shapes.
 *
 * The XML fixtures below are trimmed copies of what deloitte-kic S4C (S/4HANA,
 * client 100) returned on 2026-10-30. The decisive detail: EMPTY DDIC fields
 * arrive as SELF-CLOSING elements (`<dtel:typeName/>`, `<dtel:shortFieldLabel/>`)
 * inside a `<blue:wbobj>` carrier. The patcher used to match only the paired
 * `<x>…</x>` form, fell through to its "insert a new element" branch and placed
 * an UNPREFIXED `<typeName>` OUTSIDE the typed block — so the backend silently
 * discarded the payload and a freshly created data element could never be
 * given a domain (typeKind/typeName/labels stayed empty, activation failed
 * with "No domain or data type was defined").
 */

/** DTEL as the S/4 backend returns it for an unactivated placeholder. */
const S4_DTEL = `<?xml version="1.0" encoding="utf-8"?>` +
  `<blue:wbobj adtcore:responsible="168013" adtcore:language="ZH" adtcore:name="ZDE_168013_STATUS" ` +
  `adtcore:type="DTEL/DE" xmlns:blue="http://www.sap.com/wbobj/dictionary/dtel" ` +
  `xmlns:adtcore="http://www.sap.com/adt/core">` +
  `<adtcore:packageRef adtcore:name="$TMP" adtcore:type="DEVC/K"/>` +
  `<dtel:dataElement xmlns:dtel="http://www.sap.com/adt/dictionary/dataelements">` +
  `<dtel:typeKind>predefinedAbapType</dtel:typeKind>` +
  `<dtel:typeName/>` +
  `<dtel:dataType/>` +
  `<dtel:dataTypeLength>000000</dtel:dataTypeLength>` +
  `<dtel:dataTypeDecimals>000000</dtel:dataTypeDecimals>` +
  `<dtel:shortFieldLabel/>` +
  `<dtel:shortFieldMaxLength>10</dtel:shortFieldMaxLength>` +
  `<dtel:mediumFieldLabel/>` +
  `<dtel:longFieldLabel/>` +
  `<dtel:headingFieldLabel/>` +
  `<dtel:searchHelp/>` +
  `</dtel:dataElement></blue:wbobj>`;

/** Domain as the S/4 backend returns it: numeric values zero-padded to 6. */
const S4_DOMA = `<doma:domain adtcore:name="ZD_168013_STATUS" adtcore:type="DOMA/DD" ` +
  `xmlns:doma="http://www.sap.com/dictionary/domain" xmlns:adtcore="http://www.sap.com/adt/core">` +
  `<adtcore:packageRef adtcore:name="$TMP" adtcore:type="DEVC/K"/>` +
  `<doma:content>` +
  `<doma:typeInformation><doma:datatype/><doma:length>000000</doma:length><doma:decimals>000000</doma:decimals></doma:typeInformation>` +
  `<doma:outputInformation><doma:length>000000</doma:length><doma:conversionExit/><doma:signExists>false</doma:signExists></doma:outputInformation>` +
  `<doma:valueInformation><doma:valueTableRef/><doma:fixValues/></doma:valueInformation>` +
  `</doma:content></doma:domain>`;

/** The typed block of a patched DTEL document (for locality assertions). */
function dtelBlock(xml: string): string {
  const match = /<dtel:dataElement[\s\S]*?<\/dtel:dataElement>/.exec(xml);
  assert.ok(match, 'the patched document still carries one dtel:dataElement block');
  return match![0];
}

test('DTEL: a self-closing typeName receives the domain reference', () => {
  const out = patchStructureXml(S4_DTEL, 'DTEL', {
    properties: { typeKind: 'domain', typeName: 'ZD_168013_STATUS' },
  });
  const parsed = parseStructure(out, 'DTEL');
  assert.equal(parsed.kind, 'DTEL');
  assert.equal((parsed as { properties: Record<string, string> }).properties.typeKind, 'domain');
  assert.equal((parsed as { properties: Record<string, string> }).properties.typeName, 'ZD_168013_STATUS');
});

test('DTEL: self-closing labels are filled inside the typed block', () => {
  const out = patchStructureXml(S4_DTEL, 'DTEL', {
    labels: { shortText: 'Status', mediumText: 'Emp. Status', longText: 'Employee status', heading: 'Status' },
  });
  const labels = (parseStructure(out, 'DTEL') as { labels: Record<string, string> }).labels;
  assert.deepEqual(labels, {
    shortText: 'Status',
    mediumText: 'Emp. Status',
    longText: 'Employee status',
    heading: 'Status',
  });
});

test('DTEL: no unprefixed stray element is injected outside <dtel:dataElement>', () => {
  const out = patchStructureXml(S4_DTEL, 'DTEL', {
    properties: { typeKind: 'domain', typeName: 'ZD_168013_STATUS', dataTypeLength: '2' },
    labels: { shortText: 'Status' },
  });
  const wrapper = out.slice(0, out.indexOf('<dtel:dataElement'));
  assert.equal(/<typeName/.test(wrapper), false, 'typeName must not be inserted at the wbobj level');
  assert.equal(/<shortFieldLabel/.test(wrapper), false, 'labels must not be inserted at the wbobj level');
  assert.match(dtelBlock(out), /<dtel:typeName>ZD_168013_STATUS<\/dtel:typeName>/);
  assert.match(dtelBlock(out), /<dtel:shortFieldLabel>Status<\/dtel:shortFieldLabel>/);
});

test('DTEL: dataTypeLength is still zero-padded to 6 digits', () => {
  const out = patchStructureXml(S4_DTEL, 'DTEL', { properties: { dataType: 'CHAR', dataTypeLength: '2' } });
  const props = (parseStructure(out, 'DTEL') as { properties: Record<string, string> }).properties;
  assert.equal(props.dataType, 'CHAR');
  assert.equal(props.dataTypeLength, '000002');
});

test('DOMA: length/decimals are zero-padded and self-closing fields can be set', () => {
  const out = patchStructureXml(S4_DOMA, 'DOMA', {
    properties: { datatype: 'CHAR', length: '2', decimals: '0', conversionExit: 'ALPHA' },
  });
  const props = (parseStructure(out, 'DOMA') as { properties: Record<string, string> }).properties;
  assert.equal(props.datatype, 'CHAR');
  assert.equal(props.length, '000002');
  assert.equal(props.decimals, '000000');
  assert.equal(props.conversionExit, 'ALPHA');
});

test('DOMA: patching the length also syncs the output length (else DTEL activation fails on "maximum length 0")', () => {
  const out = patchStructureXml(S4_DOMA, 'DOMA', { properties: { datatype: 'CHAR', length: '2' } });
  const output = /<doma:outputInformation>([\s\S]*?)<\/doma:outputInformation>/.exec(out);
  assert.ok(output, 'outputInformation survives the patch');
  assert.match(output![1]!, /<doma:length>000002<\/doma:length>/);
});

test('DOMA: fixed values replace the block, including the empty self-closing form', () => {
  const out = patchStructureXml(S4_DOMA, 'DOMA', {
    fixedValues: [{ low: '01', description: 'Active' }, { low: '02', description: 'Inactive' }],
  });
  const fixed = (parseStructure(out, 'DOMA') as { fixedValues: Array<{ low: string; description?: string }> })
    .fixedValues;
  assert.deepEqual(
    fixed.map((f) => [f.low, f.description]),
    [
      ['01', 'Active'],
      ['02', 'Inactive'],
    ],
  );
});

test('patch is idempotent: patching the same values twice yields the same document', () => {
  const changes = { properties: { typeKind: 'domain', typeName: 'ZD_168013_STATUS' }, labels: { shortText: 'Status' } };
  const once = patchStructureXml(S4_DTEL, 'DTEL', changes);
  const twice = patchStructureXml(once, 'DTEL', changes);
  assert.equal(twice, once);
});
