import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ddicNameProblem, generateTableDdl, mapTableFieldType } from '../lib/index.js';

/**
 * DDIC name rules + type mapping (real-system regressions, deloitte-kic S4C
 * 2026-10-30): the backend refused `ZS_168013_EMP` / `ZT_168013_EMP` with
 * HTTP 422 "Table … (Underscore not permitted at 2nd or 3rd position)" while
 * `ZS168013_EMP` was accepted — the same class of wasted round-trip the
 * client now catches before sending.
 */

const fields = [{ name: 'ID', type: 'CHAR', length: 10, isKey: true }];

test('ddicNameProblem: rejects an underscore at the reserved 2nd/3rd character', () => {
  assert.match(ddicNameProblem('ZT_168013_EMP')!, /position 3/);
  assert.match(ddicNameProblem('ZT_168013_EMP')!, /ZT168013_EMP/);
  assert.match(ddicNameProblem('ZS_168013_EMP')!, /ZS168013_EMP/);
  assert.match(ddicNameProblem('Z_AB')!, /position 2/);
  assert.match(ddicNameProblem('ZZ_1')!, /position 3/);
  // Legal names: underscore from position 4 on, or none at all.
  assert.equal(ddicNameProblem('ZT168013_EMP'), undefined);
  assert.equal(ddicNameProblem('ZTABLE'), undefined);
  assert.match(ddicNameProblem('Z_TAB')!, /position 2/);
});

test('generateTableDdl: refuses the reserved underscore instead of a lost round-trip', () => {
  assert.throws(
    () => generateTableDdl({ name: 'ZT_168013_EMP', description: 'x', packageName: '$TMP', fields }),
    /underscore at position 3/,
  );
});

test('generateTableDdl: accepts the infix-right-after-prefix name', () => {
  const ddl = generateTableDdl({
    name: 'ZT168013_EMP',
    description: 'Employee table (test)',
    packageName: '$TMP',
    fields: [
      { name: 'EMP_ID', type: 'CHAR', length: 10, isKey: true, description: 'Employee ID' },
      { name: 'CURRENCY', type: 'CUKY' },
      { name: 'AMOUNT', type: 'CURR', length: 15, decimals: 2 },
    ],
  });
  assert.match(ddl, /define table zt168013_emp \{/);
  assert.match(ddl, /key client : abap\.clnt not null;/);
  assert.match(ddl, /key emp_id : abap\.char\(10\) not null;/);
  assert.match(ddl, /currency : abap\.cuky;/);
  assert.match(ddl, /amount : abap\.dec\(15,2\);/);
});

test('mapTableFieldType: CUKY/UNIT/LANG/CLNT no longer fall through to a data-element reference', () => {
  assert.equal(mapTableFieldType({ name: 'C', type: 'CUKY' }), 'abap.cuky');
  assert.equal(mapTableFieldType({ name: 'U', type: 'UNIT', length: 3 }), 'abap.unit(3)');
  assert.equal(mapTableFieldType({ name: 'L', type: 'LANG' }), 'abap.lang');
  assert.equal(mapTableFieldType({ name: 'M', type: 'CLNT' }), 'abap.clnt');
  // A real data element reference still passes through lower-cased.
  assert.equal(mapTableFieldType({ name: 'S', type: 'ZDE_168013_STATUS' }), 'zde_168013_status');
});
