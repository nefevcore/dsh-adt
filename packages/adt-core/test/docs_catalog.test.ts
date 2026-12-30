import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AdtRegistry,
  LockLedger,
  DebuggerManager,
  assembleAdtTools,
  builtinDefaults,
  REMOVED_A_GROUP_TOOLS,
  REMOVED_CONSOLIDATED_TOOLS,
} from '../lib/index.js';

/**
 * Docs ↔ catalog gate.
 *
 * The 0.14.0 batch (32 → 37 tools) moved the size pin in
 * test/agent_extras.test.ts and the root README, and left three documents
 * saying "32 tools": the tool reference had no entry for five registered
 * tools, the workflow mapping did not place them, and the published plugin
 * README still advertised the old family. A pin on the catalog alone cannot
 * see that. This test reads the documents that describe the CURRENT surface
 * and compares them with what `assembleAdtTools` registers — the list the
 * DSH plugin registers.
 *
 * Scope, on purpose:
 *   - Living documents only. Plans, reviews and handoffs under docs/ are
 *     records of their time and legitimately name tools that no longer
 *     exist; docs/architecture.md keeps its version-history bullets for the
 *     same reason (its diagram states a count, so that count is checked).
 *   - Current-state counts only: a line with a `→` is a changelog line.
 *   - The README `tests-N` badge is not checked — a test cannot count the
 *     suite it runs in. Update it by hand from the `pnpm test` total.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function read(relative: string): string {
  const path = join(ROOT, relative);
  assert.ok(existsSync(path), `${relative} not found — run inside the repository checkout`);
  return readFileSync(path, 'utf8');
}

/** Documents whose every `adt_*` name must be a registered tool. */
const LIVING = [
  'AGENTS.md',
  'README.md',
  'packages/dsh-plugin-abap-adt/README.md',
  'docs/tool-reference.md',
  'docs/dev-workflow.md',
  'docs/agent-guide.md',
];

/** Documents whose stated tool count must equal the catalog. */
const COUNTED = [...LIVING.filter((file) => file !== 'docs/agent-guide.md'), 'docs/architecture.md'];

/** A stated count, and the wording it is stated in. */
const COUNT_CLAIMS: Array<{ pattern: RegExp; what: string }> = [
  { pattern: /(\d+)\s*个\s*`adt_\*`\s*工具/g, what: 'N 个 `adt_*` 工具' },
  { pattern: /(\d+)\s+`adt_\*`\s+tools/g, what: 'N `adt_*` tools' },
  { pattern: /Tool family \((\d+) tools\)/g, what: 'Tool family (N tools)' },
  { pattern: /全部\s*\*\*(\d+)\s*个工具\*\*/g, what: '全部 **N 个工具**' },
  { pattern: /(\d+)\s*×\s*`?adt_\*\s*工具/g, what: 'N × adt_* 工具' },
];

/**
 * Names a living document may still mention without registering. Each one is
 * gone on purpose, and tool-reference.md names it where it says so.
 */
const RETIRED = new Set([
  ...REMOVED_A_GROUP_TOOLS,
  ...REMOVED_CONSOLIDATED_TOOLS,
  // Folded away before those two batches.
  'adt_push_object',
  'adt_release_transport',
  'adt_batch_checks',
]);

/** Every `adt_<name>` a text mentions; `adt_object_*` is a family wildcard, not a name. */
function toolNames(text: string): Set<string> {
  const names = new Set<string>();
  for (const match of text.matchAll(/\badt_[a-z0-9_]+/g)) {
    const raw = match[0];
    if (text[match.index + raw.length] === '*') continue;
    names.add(raw.replace(/_+$/, ''));
  }
  return names;
}

let registry: AdtRegistry;
let catalog: string[] = [];

before(async () => {
  registry = await AdtRegistry.create({ ...builtinDefaults(), demo: true, demoPort: 0 });
  catalog = assembleAdtTools(
    { registry, ledger: new LockLedger(), debugger: new DebuggerManager(registry) },
    { get: () => undefined } as never,
  )
    .map((tool) => tool.name)
    .sort();
});

after(async () => {
  await registry.dispose();
});

test('docs: living documents name only registered tools', () => {
  const registered = new Set(catalog);
  for (const file of LIVING) {
    const stale = [...toolNames(read(file))].filter((name) => !registered.has(name) && !RETIRED.has(name));
    assert.deepEqual(stale, [], `${file} names tools that are not registered (renamed or removed?)`);
  }
});

test('docs/tool-reference.md has an entry for every registered tool', () => {
  const text = read('docs/tool-reference.md');
  const missing = catalog.filter((name) => !new RegExp(`^### ${name}\\b`, 'm').test(text));
  assert.deepEqual(missing, [], 'add a `### adt_*` entry per tool to docs/tool-reference.md');
});

test('docs/dev-workflow.md maps every registered tool to a stage', () => {
  const text = read('docs/dev-workflow.md');
  const mentioned = toolNames(text);
  const missing = catalog.filter((name) => !mentioned.has(name));
  assert.deepEqual(missing, [], 'place every tool in the stage table of docs/dev-workflow.md');
  const heading = /^## 工具 → 阶段映射（(\d+) 个全部入图）/m.exec(text);
  assert.ok(heading, 'the mapping heading states how many tools it maps');
  assert.equal(Number(heading[1]), catalog.length, 'heading count of docs/dev-workflow.md');
});

test('packages/dsh-plugin-abap-adt/README.md lists the whole tool family', () => {
  const mentioned = toolNames(read('packages/dsh-plugin-abap-adt/README.md'));
  const missing = catalog.filter((name) => !mentioned.has(name));
  assert.deepEqual(missing, [], 'the published plugin README does not mention these tools');
});

test('docs: stated tool counts equal the registered catalog', () => {
  const problems: string[] = [];
  for (const file of COUNTED) {
    // A line with `→` is a changelog line ("工具数 32 → 37"), not a claim about now.
    const lines = read(file).split(/\r?\n/).filter((line) => !line.includes('→'));
    for (const line of lines) {
      for (const { pattern, what } of COUNT_CLAIMS) {
        for (const match of line.matchAll(pattern)) {
          if (Number(match[1]) !== catalog.length) {
            problems.push(`${file}: "${what}" says ${match[1]}, the catalog registers ${catalog.length}`);
          }
        }
      }
    }
  }
  assert.deepEqual(problems, [], 'a document states a tool count the catalog does not have');
});