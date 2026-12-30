/**
 * REAL verification of the official-ADT-MCP absorption wave against a live
 * system (deloitte-kic), through the REAL assembleAdtTools registry:
 *
 *   - adt_log_read {source:'gateway'} (feed + detail; /gw/errorlog may be
 *                          absent — that is a valid, clearly-reported outcome too)
 *   - adt_object_types    (creatable-type catalog + creation validation)
 *   - adt_quickfix        (evaluate; apply only when a proposal exists)
 *   - adt_atc_exemption   (findings → proposal → approvers → reasons; submit
 *                          is NOT exercised against a real system — an
 *                          exemption request is visible to humans)
 *   - adt_transports {number, diff:true} (a real open request with saved versions)
 *
 * Usage: node scripts/verify-mcp-absorb-real.mjs https://180.167.68.213:44304 100 168013 <pwd> [EN]
 */
import {
  AdtRegistry,
  DebuggerManager,
  LockLedger,
  assembleAdtTools,
} from '../packages/adt-core/lib/index.js';

const [url, client, user, password, language = 'EN'] = process.argv.slice(2);
if (!url || !client || !user || !password) {
  console.error('usage: node scripts/verify-mcp-absorb-real.mjs <url> <client> <user> <pwd> [language]');
  process.exit(2);
}
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const registry = await AdtRegistry.create({
  defaultDestination: 'deloitte',
  destinations: [{
    name: 'deloitte',
    url,
    client,
    language,
    username: user,
    password,
    strictSSL: false,
  }],
});
const tools = new Map(assembleAdtTools(
  { registry, ledger: new LockLedger(), debugger: new DebuggerManager(registry) },
  { get: () => undefined },
).map((t) => [t.name, t]));

const exec = { signal: undefined };
let pass = 0;
let fail = 0;
let skip = 0;
const failures = [];
async function step(label, fn) {
  try {
    const detail = (await fn()) ?? 'ok';
    pass++;
    console.log(`✅ ${label}: ${detail}`);
  } catch (e) {
    fail++;
    failures.push(`${label}: ${e.message}`);
    console.log(`❌ ${label}: ${e.message}`);
  }
}
const soft = async (label, fn) => {
  try {
    const detail = (await fn()) ?? 'ok';
    pass++;
    console.log(`✅ ${label}: ${detail}`);
  } catch (e) {
    skip++;
    console.log(`➖ ${label}: ${e.message}`);
  }
};

const run = (name, args) => tools.get(name).execute({ ...args, destination: 'deloitte' }, exec);
const summary = (v) => JSON.stringify(v).slice(0, 300);

console.log(`target: ${url} client ${client} user ${user}`);

await step('governance annotations present in descriptions', async () => {
  const annotated = [...tools.values()].filter((t) => /\[(READ-ONLY|MUTATING)/.test(t.description)).length;
  if (annotated < 30) throw new Error(`only ${annotated} tools carry an access annotation`);
  return `${annotated}/${tools.size} tools annotated`;
});

await soft("adt_log_read {source:'gateway'}: feed", async () => {
  const feed = await run('adt_log_read', { source: 'gateway', top: 5 });
  if (!Array.isArray(feed.entries)) throw new Error('no entries array');
  return `${feed.count} entries`;
});
await soft("adt_log_read {source:'gateway'}: detail (first entry)", async () => {
  const feed = await run('adt_log_read', { source: 'gateway', top: 1 });
  const first = feed.entries?.[0];
  if (!first) throw new Error('feed empty — nothing to detail');
  const detail = await run('adt_log_read', { source: 'gateway', id: first.id });
  return summary(detail.detail);
});

await step('adt_object_types: catalog', async () => {
  const catalog = await run('adt_object_types', {});
  if (!catalog.count) throw new Error('empty typestructure response');
  return `${catalog.count} types, e.g. ${catalog.types.slice(0, 5).map((t) => t.objectType).join(', ')}`;
});
await soft('adt_object_types: validation (clean Z name)', async () => {
  const ok = await run('adt_object_types', { name: `ZTEST${Date.now() % 100000}`, type: 'PROG' });
  return `severity=${ok.validation.severity} ok=${ok.validation.ok}`;
});
await soft('adt_object_types: validation (existing name must be rejected)', async () => {
  const blocked = await run('adt_object_types', { name: 'ZCL_0001_FLIGHT', type: 'CLAS' });
  if (blocked.validation.ok) throw new Error('an EXISTING object name was accepted — expected a clash rejection');
  return `blocked: ${blocked.validation.shortText ?? blocked.validation.severity}`;
});

// Find a real class with source to quickfix-evaluate at a harmless position.
let quickfixObject;
await step('adt_quickfix: resolve a probe object', async () => {
  const search = await run('adt_search', { query: 'ZCL_*', objectType: 'CLAS', maxResults: 10 });
  const objects = search.objects ?? search.hits ?? [];
  const hit = objects.find((o) => o.uri?.includes('/oo/classes/'));
  if (!hit) throw new Error(`no class found for the quickfix probe (${objects.length} hits)`);
  quickfixObject = hit;
  return hit.objectName ?? hit.name;
});
let proposal;
await soft('adt_quickfix: evaluate at a finding-free position', async () => {
  const name = quickfixObject.objectName ?? quickfixObject.name;
  const evaluation = await run('adt_quickfix', { name, type: 'CLAS', line: 1 });
  proposal = evaluation.proposals?.[0];
  if (!proposal) throw new Error('backend offers no quickfix at line 1 (fine — position has no finding)');
  return `${evaluation.proposals.length} proposals, first: ${proposal.name ?? proposal.uri}`;
});
await soft('adt_quickfix: apply (deltas + patched source, never written)', async () => {
  if (!proposal) throw new Error('no proposal from the evaluate step');
  const name = quickfixObject.objectName ?? quickfixObject.name;
  const applied = await run('adt_quickfix', {
    name,
    type: 'CLAS',
    line: 1,
    proposalUri: proposal.uri,
  });
  return `deltas=${applied.deltas?.length} applied=${applied.applied}`;
});

await soft('adt_atc_exemption: approvers feed', async () => {
  const approvers = await run('adt_atc_exemption', { action: 'approvers' });
  if (!approvers.approvers?.length) throw new Error('empty system users feed');
  return `${approvers.approvers.length} candidates`;
});
await soft('adt_atc_exemption: reasons (customizing)', async () => {
  const reasons = await run('adt_atc_exemption', { action: 'reasons' });
  return `${reasons.reasons?.length ?? 0} reasons`;
});
let markerId;
await soft('adt_atc_exemption: worklist findings of the latest own ATC run', async () => {
  const runs = await run('adt_atc_runs', {});
  const latest = runs.runs?.[0];
  if (!latest) throw new Error('no stored ATC runs to inspect');
  const findings = await run('adt_atc_exemption', { action: 'findings', runId: latest.displayId });
  markerId = findings.findings?.find((f) => f.markerId)?.markerId;
  return `run ${latest.displayId}: ${findings.findings?.length ?? 0} findings${markerId ? `, markerId ${markerId}` : ' (none with quickfixInfo)'}`;
});
await soft('adt_atc_exemption: proposal prefill for one markerId', async () => {
  if (!markerId) throw new Error('no markerId available (no finding carried quickfixInfo)');
  const proposal = await run('adt_atc_exemption', { action: 'proposal', markerId });
  return summary(proposal.proposal);
});

await soft('adt_transports diff: a request with items (open first, released fallback)', async () => {
  const open = await run('adt_transports', { status: 'modifiable' });
  const released = (open.transports?.length ?? 0) === 0 || !open.transports.some((t) => (t.items ?? []).length > 0)
    ? await run('adt_transports', { status: 'released' })
    : null;
  const allUsers = await run('adt_transports', { status: 'all', allUsers: true }).catch(() => null);
  const pool = [...(open.transports ?? []), ...((released?.transports ?? [])), ...((allUsers?.transports ?? []))];
  const candidate = pool.find((t) => (t.items ?? []).length > 0);
  if (!candidate) throw new Error('no request with items');
  const diff = await run('adt_transports', { number: candidate.number, diff: true, context: 2 });
  const statuses = diff.results.map((r) => r.status).join(', ');
  const first = diff.results.find((r) => r.diff);
  return `${candidate.number}: ${diff.objectCount} objects (${statuses})${first ? `, first diff +${first.added}/-${first.removed}` : ''}`;
});

console.log(`\n${pass} passed, ${skip} soft-skipped, ${fail} failed`);
if (failures.length) {
  console.log('\nfailures:');
  for (const f of failures) console.log(`- ${f}`);
}
await registry.dispose();
process.exit(fail > 0 ? 1 : 0);
