/**
 * Client-half registration contract without a browser:
 *
 * `client.js` is a plain `window.__ModuleLoader__` factory. Loading it in a
 * VM and invoking `apply` against a fake Cordis face proves the parts that
 * cannot be type-checked in this repository: the exported `inject` services,
 * the right-sidebar tab-type definition, the pane-body key matching that
 * definition, the session-header entry, and the removal of the old
 * `shell.overlay` registration.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const clientPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'client.js');

interface SlotRegistration {
  options: { name: string; id?: string; key?: string; order?: number; locale?: string };
  component: unknown;
}

interface TabDefinition {
  id?: string;
  kind?: string;
  priority?: string;
  title?: () => string;
  guide?: Array<{ id: string; order: number; title: () => string; description?: () => string }>;
}

function loadPlugin(): {
  apply(ctx: unknown): void;
  inject: string[];
  slots: SlotRegistration[];
  tabs: TabDefinition[];
  opened: string[];
} {
  let registration:
    | { id: string; factory(require: (name: string) => unknown): { apply(ctx: unknown): void; inject: string[] } }
    | undefined;
  const sandbox: Record<string, unknown> = {
    window: { __ModuleLoader__: { load(value: typeof registration) { registration = value; } } },
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(clientPath, 'utf8'), sandbox);
  assert.ok(registration, 'client.js registered a module factory');

  const React = {
    createElement() { return null; },
    useState() { return [null, () => undefined]; },
    useEffect() { return undefined; },
    useRef() { return { current: null }; },
    useCallback(fn: unknown) { return fn; },
    useSyncExternalStore(_subscribe: unknown, get: () => unknown) { return get(); },
    Fragment: Symbol('Fragment'),
  };
  const plugin = registration.factory((name) => {
    if (name === 'react') return React;
    throw new Error(`unexpected client module require: ${name}`);
  });

  const slots: SlotRegistration[] = [];
  const tabs: TabDefinition[] = [];
  const opened: string[] = [];
  const ctx = {
    locale: {
      bind() { return (key: string) => key; },
      register() { return () => undefined; },
      subscribe() { return () => undefined; },
    },
    effect(fn: () => unknown) {
      const dispose = fn();
      return typeof dispose === 'function' ? dispose : () => undefined;
    },
    slots: {
      inject(_slot: string, callback: () => unknown) {
        callback();
        return () => undefined;
      },
      register(options: SlotRegistration['options'], component: unknown) {
        slots.push({ options, component });
        return () => undefined;
      },
    },
    sidebarRightTabs: {
      register(definition: TabDefinition) {
        tabs.push(definition);
        return () => undefined;
      },
    },
    get(name: string) {
      if (name === 'sidebarRight') {
        return {
          openTab(kind: string) { opened.push(kind); },
          openTabIn(sessionId: string, kind: string) { opened.push(`${sessionId}:${kind}`); },
        };
      }
      return undefined;
    },
  };

  plugin.apply(ctx);
  return { ...plugin, slots, tabs, opened };
}

test('client: registers a right-sidebar page type and its pane body, not a shell overlay', () => {
  const plugin = loadPlugin();
  assert.deepEqual(Array.from(plugin.inject), ['slots', 'locale', 'sidebarRightTabs']);

  assert.equal(plugin.tabs.length, 1);
  const tab = plugin.tabs[0]!;
  assert.equal(tab.id, 'abap-workbench');
  assert.equal(tab.kind, 'abap-workbench');
  assert.equal(tab.priority, 'extension');
  assert.equal(tab.title?.(), 'title');
  assert.equal(tab.guide?.length, 1, 'one card on the right sidebar start page');
  assert.equal(tab.guide![0]!.id, tab.id);
  assert.equal(tab.guide![0]!.order, 40);
  assert.equal(tab.guide![0]!.title(), 'title');

  const body = plugin.slots.find((entry) => entry.options.name === 'sidebar.right.pane.tab');
  assert.ok(body, 'pane body registered');
  assert.equal(body!.options.key, tab.id, 'pane body key is the tab type id');

  assert.equal(
    plugin.slots.some((entry) => entry.options.name === 'conversation.session.header.actions'),
    false,
    'the session header entry is gone; the guide card is the only entry',
  );

  assert.equal(
    plugin.slots.some((entry) => entry.options.name === 'shell.overlay'),
    false,
    'the old full-window overlay must not be registered',
  );
});
