import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AdtRegistry } from '../lib/registry.js';
import { LockLedger } from '../lib/locks.js';
import { builtinDefaults } from '../lib/config.js';
import { logReadTools } from '../lib/tools/logread.js';
import { quickfixTools, applyQuickfixDeltas } from '../lib/tools/quickfix.js';
import { atcExemptionTools } from '../lib/tools/atc_exemption.js';
import { creatableTypeTools } from '../lib/tools/createtypes.js';
import { transportTools } from '../lib/tools/transports.js';
import { AdtPolicyError } from '../lib/policy.js';
import type { Context } from '@deepseek-ai/cordis';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Isolate DSH-home state from the real user home (same rationale as
// agent_tools.test.ts).
process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'abap-adt-mcp-absorb-'));

/**
 * Tool-layer tests for the official-ADT-MCP absorption wave: gateway error
 * log, quickfixes, ATC exemptions, creatable types + creation validation,
 * and the client-side transport diff — all against the in-process mock.
 */

const exec = { signal: undefined } as never;
const fakeCtx = { get: (_name: string) => undefined } as unknown as Context;

let registry: AdtRegistry;

before(async () => {
  registry = await AdtRegistry.create({ ...builtinDefaults(), demo: true, demoPort: 0 });
});

after(async () => {
  await registry.dispose();
});

const DEST = { destination: 'demo' };

function tool(name: string) {
  const deps = { registry, ledger: new LockLedger() };
  const flat = [
    ...logReadTools(deps),
    ...quickfixTools(deps),
    ...atcExemptionTools(deps),
    ...creatableTypeTools(deps),
    ...transportTools(deps),
  ];
  const found = flat.find((t) => t.name === name);
  assert.ok(found, `tool ${name} registered`);
  return found;
}

async function run(name: string, args: Record<string, unknown>): Promise<any> {
  return tool(name).execute({ ...DEST, ...args }, exec);
}

// --- adt_log_read (gateway source; merged adt_gateway_errors) -----------------

test('adt_log_read gateway: feed lists entries, user filter works', async () => {
  const all = await run('adt_log_read', { source: 'gateway' });
  assert.equal(all.source, 'gateway');
  assert.equal(all.mode, 'list');
  assert.equal(all.count, 2);
  assert.equal(all.entries[0].id, 'ICF/A1B2C3D4E5F6G7H8');
  assert.equal(all.entries[0].code, 'ICF');
  assert.equal(all.entries[0].severity, 'error');
  assert.equal(all.entries[0].message, 'Metadata request failed');
  assert.equal(all.entries[0].extra.transactionId, 'A1B2C3D4E5F6G7H8');

  const mine = await run('adt_log_read', { source: 'gateway', user: 'DEVELOPER' });
  assert.equal(mine.count, 1);
  assert.equal(mine.entries[0].user, 'DEVELOPER');
});

test('adt_log_read gateway: detail carries service, exceptions, source, call stack', async () => {
  const detail = await run('adt_log_read', { source: 'gateway', id: 'ICF/A1B2C3D4E5F6G7H8' });
  assert.equal(detail.mode, 'detail');
  const d = detail.detail;
  assert.equal(d.shortText, 'Metadata request failed');
  assert.equal(d.service.serviceName, 'ZDEMO_O2');
  assert.equal(d.exceptions.length, 1);
  assert.equal(d.errorLine, 2);
  assert.ok(d.sourceLines.some((l: { isError?: boolean }) => l.isError));
  assert.ok(d.callStack.length >= 2);
  // Legacy type + transactionId aliases address the same detail.
  const viaAlias = await run('adt_log_read', { source: 'gateway', type: 'ICF', transactionId: 'A1B2C3D4E5F6G7H8' });
  assert.equal(viaAlias.detail.id, 'ICF/A1B2C3D4E5F6G7H8');
  // One-sided lookup is rejected with a clear error.
  await assert.rejects(() => run('adt_log_read', { source: 'gateway', type: 'ICF' }), /BOTH type and transactionId/);
  await assert.rejects(() => run('adt_log_read', { source: 'gateway', id: 'ICF' }), /<type>\/<transactionId>/);
});

// --- adt_quickfix --------------------------------------------------------------

test('adt_quickfix: evaluate returns the proposal handle', async () => {
  const result = await run('adt_quickfix', { name: 'ZCL_DEMO', type: 'CLAS', line: 1 });
  assert.equal(result.proposals.length, 1);
  assert.match(result.proposals[0].uri, /\/quickfixes\//);
  assert.match(result.proposals[0].description, /mock comment/i);
});

test('adt_quickfix: apply returns deltas and the patched source', async () => {
  const evaluation = await run('adt_quickfix', { name: 'ZCL_DEMO', type: 'CLAS', line: 1 });
  const applied = await run('adt_quickfix', {
    name: 'ZCL_DEMO',
    type: 'CLAS',
    line: 1,
    proposalUri: evaluation.proposals[0].uri,
  });
  assert.equal(applied.applied, 1);
  assert.match(applied.patchedSource, /\* quickfix applied/);
});

test('applyQuickfixDeltas: multi-line replacement and out-of-range skip', () => {
  const source = 'one\ntwo\nthree';
  const patched = applyQuickfixDeltas(source, [
    { start: '2,1', end: '3,1', content: 'TWO\nTWO_B\n' },
    { start: '99,1', end: '99,2', content: 'X' },
  ]);
  assert.equal(patched.applied, 1);
  assert.equal(patched.skipped.length, 1);
  assert.equal(patched.source, 'one\nTWO\nTWO_B\nthree');
});

// --- adt_object_types ----------------------------------------------------------

test('adt_object_types: catalog lists capabilities and name lengths', async () => {
  const catalog = await run('adt_object_types', {});
  assert.equal(catalog.count, 3);
  const prog = catalog.types.find((t: { objectType: string }) => t.objectType === 'PROG/P');
  assert.equal(prog.nameMaxLength, 40);
  assert.ok(prog.capabilities.includes('validation'));
});

test('adt_object_types: validation passes clean names and blocks SAP namespace', async () => {
  const ok = await run('adt_object_types', { name: 'ZMY_REPORT', type: 'PROG' });
  assert.equal(ok.validation.ok, true);

  const blocked = await run('adt_object_types', { name: 'SAPFUZZY', type: 'PROG' });
  assert.equal(blocked.validation.ok, false);
  assert.equal(blocked.validation.severity, 'ERROR');
  assert.match(blocked.validation.shortText, /SAP namespace/);
});

// --- adt_atc_exemption ---------------------------------------------------------

test('adt_atc_exemption: worklist findings expose the markerId', async () => {
  const findings = await run('adt_atc_exemption', { action: 'findings', runId: 'ANY' });
  assert.equal(findings.findings.length, 1);
  assert.equal(findings.findings[0].markerId, 'ATC_MOCK_MARKER_1');
  assert.ok(findings.findings[0].checksum);
});

test('adt_atc_exemption: approvers, reasons, proposal prefill', async () => {
  const approvers = await run('adt_atc_exemption', { action: 'approvers' });
  assert.ok(approvers.approvers.some((a: { name: string }) => a.name === 'APPROVER1'));

  const reasons = await run('adt_atc_exemption', { action: 'reasons' });
  assert.ok(reasons.reasons.some((r: { id?: string; justificationMandatory?: boolean }) => r.id === 'OTHR' && r.justificationMandatory));

  const proposal = await run('adt_atc_exemption', { action: 'proposal', markerId: 'ATC_MOCK_MARKER_1' });
  assert.equal(proposal.proposal.package, 'ZDEMO_PKG');
  assert.equal(proposal.proposal.approver, 'APPROVER1');
  assert.equal(proposal.proposal.finding.checkId, 'SLIN_VERS');
});

test('adt_atc_exemption: submit demands confirm + justification, then succeeds', async () => {
  await assert.rejects(
    () => run('adt_atc_exemption', { action: 'submit', markerId: 'ATC_MOCK_MARKER_1', justification: 'x' }),
    /confirm:true/,
  );
  await assert.rejects(
    () => run('adt_atc_exemption', { action: 'submit', markerId: 'ATC_MOCK_MARKER_1', confirm: true }),
    /justification/,
  );
  const submitted = await run('adt_atc_exemption', {
    action: 'submit',
    markerId: 'ATC_MOCK_MARKER_1',
    confirm: true,
    justification: 'false positive — rule does not apply to generated code',
    approver: 'APPROVER1',
  });
  assert.equal(submitted.submitted, true);
  assert.equal(submitted.severity, 'S');
});

// --- adt_transports {number, diff:true} (C3; merged adt_transport_diff) ---------

test('adt_transports diff: diffs the versions recorded under the request', async () => {
  const result = await run('adt_transports', { number: 'S4HK900001', diff: true });
  assert.equal(result.number, 'S4HK900001');
  assert.ok(result.objectCount >= 1);
  // Every diffed object: current version (00001, in this request) vs the
  // initial 00000 — the mock serves 00000 with a "* mock version" prefix, so
  // the diff must show an addition.
  const first = result.results.find((r: { status: string }) => r.status === 'diffed');
  assert.ok(first, `at least one diffed object (statuses: ${result.results.map((r: { status: string }) => r.status).join(', ')})`);
  // The initial 00000 version is served with a "* mock version" prefix line
  // that the current version no longer carries — the diff must show its
  // removal from the old side.
  assert.match(first.diff, /^-.*mock version 00000/m);
});

test('adt_transports diff: object allowlist narrows the sweep', async () => {
  const all = await run('adt_transports', { number: 'S4HK900001', diff: true });
  const some = await run('adt_transports', { number: 'S4HK900001', diff: true, objects: [all.results[0].name] });
  assert.equal(some.objectCount, 1);
  assert.equal(some.results[0].name, all.results[0].name);
});

test('adt_transports: detail form stays without diff; diff keeps the allowedTransports gate', async () => {
  const detail = await run('adt_transports', { number: 'S4HK900001' });
  assert.equal(detail.number, 'S4HK900001');
  assert.ok(Array.isArray(detail.items));
  assert.equal(detail.results, undefined);

  // The diff branch must keep the allowedTransports whitelist assertion.
  const picky = await AdtRegistry.create({
    ...builtinDefaults(),
    demo: true,
    demoPort: 0,
    allowedTransports: 'S4HK900002',
  });
  try {
    const deps = { registry: picky, ledger: new LockLedger() };
    const transportsTool = transportTools(deps).find((t) => t.name === 'adt_transports')!;
    await assert.rejects(
      () => transportsTool.execute({ ...DEST, number: 'S4HK900001', diff: true }, exec),
      (error: unknown) => error instanceof AdtPolicyError && error.rule === 'allowedTransports',
    );
    // The detail form itself is not policed by allowedTransports (read-only).
    const allowed = await transportsTool.execute({ ...DEST, number: 'S4HK900001' }, exec);
    assert.equal((allowed as { number: string }).number, 'S4HK900001');
  } finally {
    await picky.dispose();
  }
});
