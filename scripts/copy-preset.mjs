/**
 * Sync the canonical preset bundle into the plugin package so the npm tarball
 * is self-sufficient: a creator-mode agent can fetch everything from npm
 * (plugin + its deps + the complete preset bundle, including the 0.2.1 display
 * metadata and icon) with no repo checkout.
 *
 * Run by the plugin package's prepack hook; output is gitignored.
 */
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'presets', 'abap-dev');
const target = join(root, 'packages', 'dsh-plugin-abap-adt', 'preset');

// The copied manifest, patch, icon, and locales are a complete bundle
// directory: recipients copy this folder to ~/.dsh/abap-adt-preset and point
// `install_bundle` at it. Recreate it so a removed source file never lingers.
rmSync(target, { recursive: true, force: true });
const files = [
  'package.json',
  'cordis.patch.yml',
  'icon.svg',
  'locale/en.json',
  'locale/zh.json',
];
for (const file of files) {
  const destination = join(target, file);
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(join(source, file), destination);
}
console.log(`preset bundle synced: presets/abap-dev/ -> packages/dsh-plugin-abap-adt/preset/ (${files.length} files)`);
