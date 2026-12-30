/**
 * DSH 0.2.2 packaging contract for this repository's two distributable
 * artifacts:
 *
 *   - `presets/abap-dev` — the agent-preset bundle installed through
 *     `plugin_manager install_bundle`;
 *   - `packages/dsh-plugin-abap-adt` — the Host plugin row it appends.
 *
 * DSH 0.2.2 keeps the 0.2.1 runtime plugin API but moves three composition
 * details this test locks in place:
 *
 *   1. the shipped `standard` preset drifted again (`tool-fs` pins
 *      `applyPatch: false`; `list_agents` moved into `tool-subagent-control`
 *      and its `list-agents` subpath row is gone; `tool-subagent` replaced
 *      `modelSelectionSettings` with `modelSelection` + `modelDiscovery`;
 *      `tool-plugin-manager` is disabled by expression; plan-mode wording) —
 *      a custom preset that claims the same baseline must follow it;
 *   2. Plugins/Settings read `meta.title`/`meta.description` from exported
 *      `locale/*.json` and an icon from `./icon` (or a manifest `icon`) —
 *      these files must exist and stay exported/packed;
 *   3. install and activation are gated by `engines.dsh` (when present it
 *      decides alone) — both artifacts must declare the supported line.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const presetDir = join(repoRoot, 'presets', 'abap-dev');
const pluginDir = join(repoRoot, 'packages', 'dsh-plugin-abap-adt');

interface PatchRow {
  id?: string;
  name?: string;
  group?: boolean;
  disabled?: unknown;
  isolate?: Record<string, unknown>;
  config?: unknown;
}

interface PresetDeclaration {
  id?: string;
  name?: string;
  config?: { id?: string; name?: string; description?: string; order?: number; plugins?: PatchRow[] };
}

const read = (path: string): string => readFileSync(path, 'utf8');
const json = <T>(path: string): T => JSON.parse(read(path)) as T;

/** The single `preset-abap-adt` declaration inserted by the bundle patch. */
function declaration(): PresetDeclaration {
  const patches = parse(read(join(presetDir, 'cordis.patch.yml')), { logLevel: 'silent' }) as Array<{
    insert?: PresetDeclaration[];
  }>;
  assert.equal(patches.length, 1, 'the bundle patch is one insert layer');
  const inserted = patches[0]?.insert ?? [];
  assert.equal(inserted.length, 1, 'exactly one preset declaration');
  return inserted[0]!;
}

/** Ids of the preset's direct child rows, in declaration order. */
function rowIds(rows: PatchRow[]): string[] {
  return rows.map((row) => row.id ?? '(missing id)');
}

function row(rows: PatchRow[], id: string): PatchRow {
  const found = rows.find((candidate) => candidate.id === id);
  assert.ok(found, `row ${id} exists`);
  return found;
}

/** Every package specifier a preset row may reference must ship with DSH 0.2.2. */
function assertShippedPackages(rows: PatchRow[]): void {
  for (const child of rows) {
    const name = child.name ?? '';
    if (name === '' || name === 'cordis:group' || name.startsWith('file:')) continue;
    assert.match(name, /^@deepseek-ai\//, `row ${child.id} names a shipped DSH package (got ${name})`);
  }
}

test('preset: declares ABAP Development on the shipped standard baseline', () => {
  const preset = declaration();
  assert.equal(preset.id, 'preset-abap-adt');
  assert.equal(preset.name, '@deepseek-ai/dsh-agent-preset');
  assert.equal(preset.config?.id, 'abap-adt');
  assert.equal(preset.config?.name, 'ABAP Development');
  assert.ok((preset.config?.description ?? '').length > 0);
  assert.ok(Array.isArray(preset.config?.plugins), 'plugins is an entry list');
});

test('preset: composition matches the DSH 0.2.2 standard baseline', () => {
  const plugins = declaration().config!.plugins!;
  const ids = rowIds(plugins);

  // Deliberate ABAP differences: ABAP persona + the adt_* plugin row, and
  // skill-filesystem stays stripped (audit D2).
  assert.ok(ids.includes('persona'));
  assert.ok(ids.includes('abap-adt'));
  assert.equal(ids.includes('skill-filesystem'), false, 'plugin-authoring skill row is stripped');

  // Rows the shipped standard preset composes (0.2.1 baseline + 0.2.2 drift).
  for (const id of ['time-context', 'tool-schedule', 'tool-plugin-market']) {
    assert.ok(ids.includes(id), `0.2.1 baseline row ${id} is composed`);
  }
  assert.equal(row(plugins, 'time-context').name, '@deepseek-ai/dsh-time-context');
  assert.equal(row(plugins, 'tool-schedule').name, '@deepseek-ai/dsh-tool-schedule');
  assert.equal(row(plugins, 'tool-plugin-market').name, '@deepseek-ai/dsh-plugin-market/tools');
  assert.equal(row(plugins, 'tool-plugin-market').disabled, true);

  // Rows the shipped standard preset no longer mounts.
  for (const id of ['tool-ralph', 'tool-subagent-codex', 'tool-subagent-claude-code']) {
    assert.equal(ids.includes(id), false, `stale row ${id} is not composed`);
  }

  // 0.2.2: `apply_patch` stays off beside edit.
  assert.deepEqual((row(plugins, 'tool-fs').config as Record<string, unknown>) ?? {}, { applyPatch: false });

  // 0.2.2: plugin-manager is gated on a profile context, not hard-disabled.
  // (A plain YAML parse keeps the `!!js` payload as its source text.)
  assert.equal(row(plugins, 'tool-plugin-manager').disabled, "!ctx.get('profileContext')");

  // No duplicate row ids: the Loader addresses rows by id.
  assert.equal(new Set(ids).size, ids.length, 'row ids are unique');

  assertShippedPackages(plugins);
});

test('preset: delegation group follows the 0.2.2 subagent config', () => {
  const delegation = row(declaration().config!.plugins!, 'delegation');
  assert.equal(delegation.name, 'cordis:group');
  const children = delegation.config as PatchRow[];
  assert.ok(Array.isArray(children));
  const childIds = rowIds(children);
  assert.ok(childIds.includes('tool-subagent'));
  assert.ok(childIds.includes('tool-subagent-fork'));
  assert.ok(childIds.includes('workflow-ptc'));
  assert.ok(childIds.includes('tool-workflow'));

  // 0.2.2 folded `list_agents` into tool-subagent-control: the separate
  // `@deepseek-ai/dsh-tool-subagent-control/list-agents` subpath is gone, and
  // a row naming it cannot resolve.
  assert.equal(childIds.includes('tool-subagent-list-agents'), false, 'list-agents row is retired');
  assert.equal(row(children, 'tool-subagent-control').name, '@deepseek-ai/dsh-tool-subagent-control');

  for (const id of ['tool-subagent', 'tool-subagent-fork']) {
    const config = row(children, id).config as Record<string, unknown>;
    assert.equal('backgroundMode' in config, false, `${id} carries no removed field`);
    assert.equal('modelSelectionSettings' in config, false, `${id} uses the 0.2.2 model-selection keys`);
  }
  const spawn = row(children, 'tool-subagent').config as Record<string, unknown>;
  assert.equal(spawn.provider, 'spawn');
  assert.equal(spawn.modelSelection, true);
  assert.equal(spawn.modelDiscovery, true);
});

test('preset: prompt templates use only registered variables', () => {
  const text = read(join(presetDir, 'cordis.patch.yml'));
  const persona = row(declaration().config!.plugins!, 'persona');
  const prefix = (persona.config as Record<string, unknown>).prefix;
  assert.equal(typeof prefix, 'string');

  // DSH 0.2.1 registers exactly `provider` and `model` for prompt assembly. An
  // unknown name throws while assembling the section — e.g. `{{cwd}}`, which
  // the shipped preset stopped using when its persona suffix was removed.
  const names = [...text.matchAll(/\{\{([^}]+)\}\}/g)].map((match) => match[1]);
  assert.ok(names.length > 0, 'the persona is a template');
  for (const name of names) {
    assert.ok(name === 'model' || name === 'provider', `registered prompt variable: ${name}`);
  }
  assert.equal((prefix as string).includes('{{cwd}}'), false, 'cwd is no longer a registered variable');
});

test('preset: plan mode uses the shipped 0.2.2 approval wording', () => {
  const planning = row(declaration().config!.plugins!, 'planning');
  const children = planning.config as PatchRow[];
  const section = (row(children, 'plan-mode').config as Record<string, unknown>).section as string;
  assert.match(section, /the user approves your plan through exit_plan_mode/);
});

test('preset: the abap-adt row points at the built plugin entry with an absolute file URL', () => {
  const abap = row(declaration().config!.plugins!, 'abap-adt');
  const name = abap.name ?? '';
  // Preset rows resolve from the agent-preset registry anchor inside the DSH
  // installation, so only an absolute file URL is reliable in a checkout.
  assert.match(name, /^file:\/\/\/.*\/packages\/dsh-plugin-abap-adt\/lib\/index\.js$/);
  assert.equal(name.includes('\\'), false, 'file URL uses forward slashes');
  assert.deepEqual(abap.config, { demo: true });
});

test('preset bundle: display metadata, icon, exports, files and engine gate', () => {
  const pkg = json<{
    name: string;
    private?: boolean;
    icon?: string;
    exports?: Record<string, unknown>;
    files?: string[];
    dsh?: { bundle?: { patch?: string } };
    engines?: Record<string, string>;
  }>(join(presetDir, 'package.json'));

  assert.equal(pkg.name, '@nefevcore/abap-adt-preset');
  assert.equal(pkg.private, true);
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml');
  assert.equal(pkg.engines?.dsh, '^0.2.2-rc.1', 'install/activation gate matches the supported DSH line');
  assert.equal(pkg.icon, './icon.svg');

  // readPluginMeta resolves `<specifier>/locale/*.json` and `<specifier>/icon`;
  // `./package.json` is the fallback source for title/description.
  assert.equal(pkg.exports?.['./package.json'], './package.json');
  assert.equal(pkg.exports?.['./locale/*.json'], './locale/*.json');
  assert.equal(pkg.exports?.['./icon'], './icon.svg');

  for (const required of ['cordis.patch.yml', 'package.json', 'icon.svg']) {
    assert.ok(pkg.files?.includes(required), `packed file list includes ${required}`);
  }
  assert.ok(pkg.files?.includes('locale/*.json'), 'packed file list includes locale/*.json');

  assert.equal(existsSync(join(presetDir, 'cordis.patch.yml')), true);
  assertIcon(join(presetDir, 'icon.svg'));
  assertLocale(join(presetDir, 'locale', 'en.json'));
  assertLocale(join(presetDir, 'locale', 'zh.json'));
});

test('plugin: 0.2.2 display metadata, package exports and engine gate', () => {
  const pkg = json<{
    name: string;
    icon?: string;
    exports?: Record<string, unknown>;
    files?: string[];
    engines?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    dsh?: unknown;
  }>(join(pluginDir, 'package.json'));

  assert.equal(pkg.name, '@nefevcore/abap-adt-dsh-plugin');
  // Deliberately not a bundle: the plugin must only load inside the preset.
  assert.equal(pkg.dsh, undefined, 'the plugin package declares no dsh.bundle');
  assert.equal(pkg.engines?.dsh, '^0.2.2-rc.1');
  assert.equal(pkg.peerDependencies?.['@deepseek-ai/cordis'], '^4.0.5');
  assert.equal(pkg.icon, './icon.svg');
  assert.equal(pkg.exports?.['./locale/*.json'], './locale/*.json');
  assert.equal(pkg.exports?.['./icon'], './icon.svg');
  assert.equal(pkg.exports?.['./package.json'], './package.json');

  assert.equal(pkg.files?.includes('lib'), true);
  assert.equal(pkg.files?.includes('preset'), true, 'the npm tarball ships the preset bundle');
  assert.equal(pkg.files?.includes('icon.svg'), true);
  assert.equal(pkg.files?.includes('locale/*.json'), true);

  assertIcon(join(pluginDir, 'icon.svg'));
  assertLocale(join(pluginDir, 'locale', 'en.json'));
  assertLocale(join(pluginDir, 'locale', 'zh.json'));
});

function assertLocale(path: string): void {
  const locale = json<{ meta?: { title?: unknown; description?: unknown } }>(path);
  assert.equal(typeof locale.meta?.title, 'string', `${path} has meta.title`);
  assert.ok((locale.meta?.title as string).trim().length > 0, `${path} title is not empty`);
  assert.equal(typeof locale.meta?.description, 'string', `${path} has meta.description`);
  assert.ok((locale.meta?.description as string).trim().length > 0, `${path} description is not empty`);
}

function assertIcon(path: string): void {
  assert.equal(existsSync(path), true, `${path} exists`);
  const size = statSync(path).size;
  assert.ok(size <= 256 * 1024, `${path} stays under the 256 KiB icon limit (${size} bytes)`);
  const svg = read(path).trim();
  assert.ok(svg.startsWith('<svg'), `${path} is an SVG document`);
  assert.match(svg, /viewBox=/, `${path} declares a viewBox`);
}
