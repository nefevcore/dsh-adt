/**
 * ABAP Workbench bridge.
 *
 * The Workbench page is a profile-level bundle. This preset adapter attaches
 * the session's LIVE ADT stack to it:
 *
 *   - provider: system reads / searches / package listings / active-vs-saved
 *     comparisons execute through `registry.require(...)`, exactly like the
 *     tools (same destinations, policy, credentials, workspace view);
 *   - capture: every `adt_object_write|edit|delete` is bracketed by a
 *     source read, so the Workbench can show the exact before/after diff the
 *     edit produced. `adt_object_read` records the opened system source.
 *
 * Everything here is best-effort and isolated from the tool result: a failed
 * capture never changes what the agent sees. The whole integration is a no-op
 * when the Workbench bundle is not installed (`ctx.get('abapWorkbench')`
 * returns undefined), so the toolset keeps working without the UI.
 */
import type { Context } from '@deepseek-ai/cordis';
import { AdtError, type AdtObjectRef } from '@nefevcore/abap-adt-protocol';
import {
  diffLines,
  resolveObject,
  unifiedDiff,
  type AdtFileSystem,
  type AdtRegistry,
  type RegistryDestination,
} from '@nefevcore/abap-adt-core';

/** Tools whose source change is captured as a Workbench diff. */
const CHANGE_TOOLS = new Set(['adt_object_write', 'adt_object_edit', 'adt_object_delete']);
/** The read tool: records the system source as a preview + diff baseline. */
const READ_TOOL = 'adt_object_read';
/** Object categories whose representation under /source/main is source text. */
const SOURCE_CATEGORIES = new Set(['CLAS', 'INTF', 'PROG', 'INCL', 'REPT', 'DDLS', 'DDLX', 'DCLS', 'BDEF', 'SRVD', 'FUGR']);
/** Above this size a capture is skipped rather than shipping megabytes to the page. */
const MAX_CAPTURE_CHARS = 2 * 1024 * 1024;

interface WorkbenchDestination {
  name: string;
  description?: string;
  mock?: boolean;
  transport?: string;
  workspaceFile?: string;
}
interface WorkbenchReadRequest {
  destination?: string;
  objectUri?: string;
  type?: string;
  name?: string;
  version?: 'active' | 'inactive' | 'saved' | 'latest';
  cwd?: string;
  signal?: AbortSignal;
}
interface WorkbenchReadResult {
  destination: string;
  uri: string;
  type: string;
  name: string;
  description?: string;
  source: string;
  totalLines: number;
  version?: string;
}
interface WorkbenchSearchRequest {
  destination?: string;
  query: string;
  maxResults?: number;
  cwd?: string;
  signal?: AbortSignal;
}
interface WorkbenchSearchResult {
  objects: Array<{ name: string; type: string; label?: string; uri: string; description?: string; packageName?: string }>;
  note?: string;
}
interface WorkbenchPackageRequest {
  destination?: string;
  packageName: string;
  objectType?: string;
  cwd?: string;
  signal?: AbortSignal;
}
interface WorkbenchPackageResult {
  objects: Array<{ name: string; type: string; uri: string; category?: string }>;
  note?: string;
  truncated?: boolean;
  limit?: number;
}
interface WorkbenchPackagesRequest {
  destination?: string;
  query?: string;
  cwd?: string;
  signal?: AbortSignal;
}
interface WorkbenchPackagesResult {
  packages: Array<{ name: string; description?: string }>;
  note?: string;
}
interface WorkbenchDiffRequest {
  destination?: string;
  objectUri?: string;
  type?: string;
  name?: string;
  cwd?: string;
  signal?: AbortSignal;
}
interface WorkbenchDiffResult {
  before: string;
  after: string;
  unified: string;
  added: number;
  removed: number;
  labels?: { before?: string; after?: string };
  note?: string;
}
interface WorkbenchVersion {
  versionId: string;
  author?: string;
  updatedAt?: string;
  title?: string;
  transportRequest?: string;
  contentUri?: string;
}
interface WorkbenchProvider {
  id: string;
  destinations(cwd?: string): Promise<WorkbenchDestination[]>;
  read(request: WorkbenchReadRequest): Promise<WorkbenchReadResult>;
  search(request: WorkbenchSearchRequest): Promise<WorkbenchSearchResult>;
  packageContent(request: WorkbenchPackageRequest): Promise<WorkbenchPackageResult>;
  listPackages?(request: WorkbenchPackagesRequest): Promise<WorkbenchPackagesResult>;
  versions?(request: WorkbenchDiffRequest): Promise<WorkbenchVersion[]>;
  diffVersions?(request: WorkbenchDiffRequest): Promise<WorkbenchDiffResult>;
}
interface WorkbenchReadInput {
  sessionId: string;
  destination: string;
  type: string;
  name: string;
  uri?: string;
  description?: string;
  source?: string;
  totalLines?: number;
  at?: string;
}
interface WorkbenchChangeInput {
  sessionId: string;
  destination: string;
  type: string;
  name: string;
  uri?: string;
  tool: string;
  status: 'modified' | 'created' | 'deleted';
  before: string;
  after: string;
  unified: string;
  added: number;
  removed: number;
  transport?: string;
  transportSource?: string;
  persisted?: boolean;
  activated?: boolean;
  note?: string;
}
/** Structural face of the Workbench service (provided by the workbench bundle). */
interface WorkbenchSink {
  attach(provider: WorkbenchProvider): () => void;
  recordRead(input: WorkbenchReadInput): void;
  baseline(query: { destination: string; type: string; name: string }): string | undefined;
  recordChange(input: WorkbenchChangeInput): void;
}

interface Logger {
  debug?(message: string, ...args: unknown[]): void;
  info?(message: string, ...args: unknown[]): void;
  warn?(message: string, ...args: unknown[]): void;
  error?(message: string, ...args: unknown[]): void;
}

interface Capture {
  sessionId: string;
  cwd?: string;
  entry: RegistryDestination;
  ref: AdtObjectRef;
  destination: string;
  type: string;
  name: string;
  before: string;
}

function optStr(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function categoryOf(type: string | undefined): string {
  return ((type ?? '').split('/')[0] ?? '').toUpperCase();
}

function typeFromUri(uri: string | undefined): string | undefined {
  if (!uri) return undefined;
  const lower = uri.toLowerCase();
  const table: Array<[string, string]> = [
    ['/sap/bc/adt/oo/classes/', 'CLAS'],
    ['/sap/bc/adt/oo/interfaces/', 'INTF'],
    ['/sap/bc/adt/programs/includes/', 'INCL'],
    ['/sap/bc/adt/programs/programs/', 'PROG'],
    ['/sap/bc/adt/ddic/ddl/sources/', 'DDLS'],
    ['/sap/bc/adt/ddlx/sources/', 'DDLX'],
    ['/sap/bc/adt/acm/dcl/sources/', 'DCLS'],
    ['/sap/bc/adt/bo/behaviordefinitions/', 'BDEF'],
    ['/sap/bc/adt/ddic/srvd/sources/', 'SRVD'],
    ['/sap/bc/adt/functions/groups/', 'FUGR'],
  ];
  for (const [prefix, type] of table) if (lower.startsWith(prefix)) return type;
  return undefined;
}

function nameFromUri(uri: string | undefined): string | undefined {
  if (!uri) return undefined;
  const clean = uri.replace(/\/source\/main\/?$/i, '').replace(/[/?#].*$/, '');
  const last = clean.split('/').pop();
  return last ? last.toUpperCase() : undefined;
}

function sessionHeader(exec: unknown): { id?: unknown; cwd?: unknown } | undefined {
  const agent = (exec as { agent?: { session?: { header?: { id?: unknown; cwd?: unknown } } } } | undefined)?.agent;
  return agent?.session?.header;
}

function sessionIdOf(exec: unknown): string | undefined {
  const id = sessionHeader(exec)?.id;
  return typeof id === 'string' && id.length > 0 ? id : undefined;
}

function sessionCwdOf(exec: unknown): string | undefined {
  const cwd = sessionHeader(exec)?.cwd;
  return typeof cwd === 'string' && cwd.length > 0 ? cwd : undefined;
}

function lineCount(source: string): number {
  const lines = source.split('\n');
  return source.endsWith('\n') ? lines.length - 1 : lines.length;
}

function resultField(result: unknown, key: string): unknown {
  return result !== null && typeof result === 'object' ? (result as Record<string, unknown>)[key] : undefined;
}

/**
 * Line diff with an honest empty-file representation. `diffLines('', x)` would
 * treat the empty string as one empty line and report a phantom deletion, so
 * creation and deletion are rendered as pure add/remove hunks.
 */
export function buildSourceDiff(before: string, after: string): { unified: string; added: number; removed: number } {
  if (before.length === 0) {
    const lines = after.split('\n');
    if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    return {
      unified: `@@ -0,0 +1,${lines.length} @@\n${lines.map((line) => `+${line}`).join('\n')}\n`,
      added: lines.length,
      removed: 0,
    };
  }
  if (after.length === 0) {
    const lines = before.split('\n');
    if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    return {
      unified: `@@ -1,${lines.length} +0,0 @@\n${lines.map((line) => `-${line}`).join('\n')}\n`,
      added: 0,
      removed: lines.length,
    };
  }
  const ops = diffLines(before, after);
  return {
    unified: unifiedDiff(before, after, 3),
    added: ops.filter((op) => op.kind === '+').length,
    removed: ops.filter((op) => op.kind === '-').length,
  };
}

/** Service lookup that tolerates lean/fake host contexts without `get`. */
function serviceOf(ctx: Context, name: string): unknown {
  const get = (ctx as unknown as { get?: (key: string) => unknown }).get;
  return typeof get === 'function' ? get.call(ctx, name) : undefined;
}

/**
 * Read an object and return its source, or `''` when the backend says it does
 * not exist (a create). Any other failure aborts the capture: a transient
 * network error must never be recorded as a creation/deletion diff.
 */
async function readSourceOrEmpty(entry: RegistryDestination, ref: AdtObjectRef, signal?: AbortSignal): Promise<string> {
  try {
    const parsed = await entry.client.readSource(ref.uri, { signal });
    return parsed.source;
  } catch (error) {
    if (error instanceof AdtError && error.status === 404) return '';
    throw error;
  }
}

/** The Workbench bridge instance for one `abap-adt` plugin mount. */
export interface WorkbenchIntegration {
  readonly enabled: boolean;
  wrap<T>(toolName: string, args: Record<string, unknown>, exec: unknown, run: () => Promise<T>): Promise<T>;
  dispose(): void;
}

export function createWorkbenchIntegration(options: {
  ctx: Context;
  registry: AdtRegistry;
  logger?: Logger;
}): WorkbenchIntegration {
  const { ctx, registry } = options;
  const warn = options.logger?.warn?.bind(options.logger) ?? (() => undefined);

  // The Workbench bundle is a profile plugin; the preset mount can be created
  // before or after it (both are root Loader entries). Resolve the service
  // lazily: direct read now, otherwise wait through `ctx.inject`, so exactly
  // one provider is attached whenever the service appears.
  let sink: WorkbenchSink | undefined;
  let detach: (() => void) | undefined;
  const providerId = `abap-adt:${Math.random().toString(36).slice(2)}`;

  function attach(candidate: WorkbenchSink): void {
    if (sink === candidate) return;
    // A Workbench plugin remount publishes a fresh service; move the provider
    // instead of leaving it on the disposed store.
    detach?.();
    sink = candidate;
    detach = candidate.attach(provider);
  }

  const provider: WorkbenchProvider = {
    id: providerId,

    async destinations(cwd) {
      const view = await registry.viewFor(cwd);
      return [...view.destinations.values()].map((entry) => ({
        name: entry.config.name,
        ...(entry.description ? { description: entry.description } : {}),
        mock: entry.mock,
        transport: entry.transport,
        ...(view.workspaceFile ? { workspaceFile: view.workspaceFile } : {}),
      }));
    },

    async read(request) {
      const entry = await registry.require(request.destination, request.cwd);
      const ref = await resolveObject(
        entry.client,
        { objectUri: request.objectUri, name: request.name, type: request.type },
        { signal: request.signal },
      );
      const version = request.version === 'active' ? 'active' : request.version === 'inactive' ? 'inactive' : undefined;
      const parsed = await entry.client.readSource(ref.uri, { ...(version ? { version } : {}), signal: request.signal });
      const description = parsed.properties.find((property) => property.key === 'description')?.value;
      return {
        destination: entry.config.name,
        uri: ref.uri,
        type: ref.type,
        name: ref.name,
        ...(description ? { description } : {}),
        source: parsed.source,
        totalLines: lineCount(parsed.source),
        ...(request.version ? { version: request.version } : {}),
      };
    },

    async search(request) {
      const entry = await registry.require(request.destination, request.cwd);
      const result = await entry.client.search(request.query, {
        operation: 'objectSearch',
        maxResults: Math.min(Math.max(request.maxResults ?? 60, 1), 200),
        signal: request.signal,
      });
      return {
        objects: result.objects.map((hit) => ({
          name: hit.objectName,
          type: hit.type,
          ...(hit.typeLabel ? { label: hit.typeLabel } : {}),
          uri: hit.uri,
          ...(hit.description ? { description: hit.description } : {}),
          ...(hit.packageName ? { packageName: hit.packageName } : {}),
        })),
        ...(result.note ? { note: result.note } : {}),
      };
    },

    async packageContent(request) {
      const entry = await registry.require(request.destination, request.cwd);
      // ADT search backends cap a single result set; ask for a large page and
      // report when the cap was reached. The UI can then narrow by object type.
      const limit = 2000;
      if (request.objectType) {
        const category = (request.objectType.split('/')[0] ?? '').toUpperCase();
        const result = await entry.client.search('*', {
          operation: 'objectSearch',
          objectType: request.objectType,
          packageName: request.packageName,
          maxResults: limit,
          signal: request.signal,
        });
        const objects = result.objects
          .filter((hit) => {
            const hitPackage = hit.packageName ? hit.packageName.toUpperCase() : undefined;
            if (hitPackage && hitPackage !== request.packageName.toUpperCase()) return false;
            return (hit.type.split('/')[0] ?? '').toUpperCase() === category;
          })
          .map((hit) => ({
            name: hit.objectName,
            type: hit.type,
            uri: hit.uri,
            ...(hit.category ? { category: hit.category } : { category: category }),
          }));
        return {
          objects,
          limit,
          ...(objects.length >= limit ? { truncated: true } : {}),
          ...(result.note ? { note: result.note } : {}),
        };
      }
      const objects = await entry.client.packageContent(request.packageName, { maxResults: limit, signal: request.signal });
      return {
        objects: objects.map((object) => ({
          name: object.name,
          type: object.type,
          uri: object.uri,
          ...(object.category ? { category: object.category } : {}),
        })),
        limit,
        ...(objects.length >= limit ? { truncated: true } : {}),
      };
    },

    async listPackages(request) {
      const entry = await registry.require(request.destination, request.cwd);
      if (entry.mock) {
        // The mock's search is object-only; seed its known demo package so the
        // tree is useful without a real package directory service.
        return { packages: [{ name: 'ZPACK_DEMO', description: 'Demo package (mock)' }] };
      }
      try {
        // The ADT search service is the only portable package directory: filter
        // by the package object type and keep only actual package hits. On
        // minimal backends this yields nothing; the client then relies on
        // `$TMP`, packages seen in the session, and the manual "add package"
        // input.
        const query = request.query && request.query.length > 0 ? request.query : '*';
        const result = await entry.client.search(query, {
          operation: 'objectSearch',
          objectType: 'DEVC/K',
          maxResults: 200,
          signal: request.signal,
        });
        const packages = result.objects
          .filter((hit) => /^DEVC\b/i.test(hit.type) || /\/packages\//i.test(hit.uri))
          .map((hit) => ({
            name: hit.objectName.toUpperCase(),
            ...(hit.description ? { description: hit.description } : {}),
          }));
        return {
          packages,
          ...(packages.length === 0
            ? { note: 'The backend returned no package objects; add a package by name below.' }
            : {}),
        };
      } catch (error) {
        if (request.signal?.aborted) throw error;
        return {
          packages: [],
          note: `Package discovery is unavailable on this backend (${(error as Error).message}); add a package by name below.`,
        };
      }
    },

    async versions(request) {
      const entry = await registry.require(request.destination, request.cwd);
      const ref = await resolveObject(
        entry.client,
        { objectUri: request.objectUri, name: request.name, type: request.type },
        { signal: request.signal },
      );
      const versions = await entry.client.getVersions(ref.uri, { signal: request.signal });
      return versions.map((version) => ({
        versionId: version.versionId,
        ...(version.author ? { author: version.author } : {}),
        ...(version.updatedAt ? { updatedAt: version.updatedAt } : {}),
        ...(version.title ? { title: version.title } : {}),
        ...(version.transportRequest ? { transportRequest: version.transportRequest } : {}),
        ...(version.contentUri ? { contentUri: version.contentUri } : {}),
      }));
    },

    async diffVersions(request) {
      const entry = await registry.require(request.destination, request.cwd);
      const ref = await resolveObject(
        entry.client,
        { objectUri: request.objectUri, name: request.name, type: request.type },
        { signal: request.signal },
      );
      const current = await entry.client.readSource(ref.uri, { signal: request.signal });
      const active = await entry.client.readSource(ref.uri, { version: 'active', signal: request.signal });
      const diff = buildSourceDiff(active.source, current.source);
      return {
        before: active.source,
        after: current.source,
        unified: diff.unified,
        added: diff.added,
        removed: diff.removed,
        labels: { before: 'Active', after: 'Saved' },
      };
    },
  };

  // Attach now when the service is already mounted; otherwise wait for it
  // through Cordis injection (the profile bundle may load after this mount).
  const direct = serviceOf(ctx, 'abapWorkbench') as WorkbenchSink | undefined;
  if (direct) attach(direct);
  else {
    const inject = (ctx as unknown as { inject?: (deps: string[], callback: (child: Context) => void) => unknown }).inject;
    if (typeof inject === 'function') {
      inject.call(ctx, ['abapWorkbench'], (child: Context) => {
        const candidate = serviceOf(child, 'abapWorkbench') as WorkbenchSink | undefined;
        if (candidate) attach(candidate);
      });
    }
  }

  /** Remember the source the agent actually read (the diff base for later edits). */
  async function recordRead(args: Record<string, unknown>, exec: unknown, value: unknown): Promise<void> {
    if (!sink) return;
    const sessionId = sessionIdOf(exec);
    if (!sessionId) return;
    const source = resultField(value, 'source');
    if (typeof source !== 'string') return;
    const type = optStr(resultField(value, 'type')) ?? optStr(args['type']) ?? typeFromUri(optStr(resultField(value, 'uri')) ?? optStr(args['objectUri'])) ?? 'OBJECT';
    const name = optStr(resultField(value, 'name')) ?? optStr(args['name']) ?? nameFromUri(optStr(resultField(value, 'uri')) ?? optStr(args['objectUri']));
    if (!name) return;

    const cwd = sessionCwdOf(exec);
    const localCopy = optStr(resultField(value, 'localCopy'));
    let destination = localCopy ? /\.adt-snapshots[\\/]([^\\/]+)[\\/]/.exec(localCopy)?.[1] : undefined;
    if (!destination) {
      try {
        destination = (await registry.require(optStr(args['destination']), cwd)).config.name;
      } catch {
        return;
      }
    }

    // A windowed/method read is not a valid diff base; the full snapshot (when
    // the read tool saved one) is. Read it best-effort, never failing the call.
    const startLine = resultField(value, 'startLine');
    const endLine = resultField(value, 'endLine');
    const totalLines = resultField(value, 'totalLines');
    const windowed = defaultFalseReadWindow(startLine, endLine, totalLines, resultField(value, 'method'));
    let fullSource = windowed ? undefined : source;
    if (windowed && localCopy) {
      const fs = serviceOf(ctx, 'fs') as AdtFileSystem | undefined;
      if (fs) {
        try {
          const target = await fs.resolve(localCopy, cwd ? { cwd } : undefined);
          fullSource = await fs.readText(target);
        } catch {
          fullSource = undefined;
        }
      }
    }

    sink.recordRead({
      sessionId,
      destination,
      type,
      name,
      ...(optStr(resultField(value, 'uri')) ? { uri: optStr(resultField(value, 'uri'))! } : {}),
      ...(optStr(resultField(value, 'description')) ? { description: optStr(resultField(value, 'description'))! } : {}),
      ...(fullSource !== undefined ? { source: fullSource } : {}),
      ...(typeof totalLines === 'number' ? { totalLines } : {}),
    });
  }

  function defaultFalseReadWindow(
    startLine: unknown,
    endLine: unknown,
    totalLines: unknown,
    method: unknown,
  ): boolean {
    if (typeof method === 'string' && method.length > 0) return true;
    if (typeof startLine !== 'number' || typeof endLine !== 'number' || typeof totalLines !== 'number') return false;
    return startLine > 1 || endLine < totalLines;
  }

  /** Resolve the object reference and read the pre-edit source. */
  async function prepareCapture(args: Record<string, unknown>, exec: unknown): Promise<Capture | undefined> {
    const sessionId = sessionIdOf(exec);
    if (!sessionId) return undefined;
    const objectUri = optStr(args['objectUri']);
    const type = optStr(args['type']) ?? typeFromUri(objectUri);
    const name = optStr(args['name']) ?? nameFromUri(objectUri);
    if (!name) return undefined;
    if (type && !SOURCE_CATEGORIES.has(categoryOf(type))) return undefined;
    const cwd = sessionCwdOf(exec);
    const entry = await registry.require(optStr(args['destination']), cwd);
    const ref = await resolveObject(entry.client, { objectUri, name, type }, { signal: exec ? (exec as { signal?: AbortSignal }).signal : undefined });
    if (!SOURCE_CATEGORIES.has(categoryOf(ref.type))) return undefined;
    const before = await readSourceOrEmpty(entry, ref, exec ? (exec as { signal?: AbortSignal }).signal : undefined);
    return {
      sessionId,
      ...(cwd ? { cwd } : {}),
      entry,
      ref,
      destination: entry.config.name,
      type: ref.type,
      name: ref.name,
      before,
    };
  }

  /** Read the post-edit source and record the diff. */
  async function recordChange(capture: Capture, toolName: string, result: unknown, exec: unknown): Promise<void> {
    if (!sink) return;
    const signal = exec ? (exec as { signal?: AbortSignal }).signal : undefined;
    const after = toolName === 'adt_object_delete' ? '' : await readSourceOrEmpty(capture.entry, capture.ref, signal);
    if (after === capture.before) return;
    if (capture.before.length > MAX_CAPTURE_CHARS || after.length > MAX_CAPTURE_CHARS) {
      warn(`abap-workbench: ${capture.name} is too large for a captured diff (${capture.before.length}/${after.length} chars)`);
      return;
    }
    const diff = buildSourceDiff(capture.before, after);
    if (!diff.unified) return;
    const status = capture.before.length === 0 && after.length > 0 ? 'created' : after.length === 0 && capture.before.length > 0 ? 'deleted' : 'modified';
    const transport = optStr(resultField(result, 'transport'));
    const transportSource = optStr(resultField(result, 'transportSource'));
    const persisted = resultField(result, 'persisted');
    const activated = resultField(result, 'activated');
    sink.recordChange({
      sessionId: capture.sessionId,
      destination: capture.destination,
      type: capture.type,
      name: capture.name,
      ...(capture.ref.uri ? { uri: capture.ref.uri } : {}),
      tool: toolName,
      status,
      before: capture.before,
      after,
      unified: diff.unified,
      added: diff.added,
      removed: diff.removed,
      ...(transport ? { transport } : {}),
      ...(transportSource ? { transportSource } : {}),
      ...(typeof persisted === 'boolean' ? { persisted } : {}),
      ...(typeof activated === 'boolean' ? { activated } : {}),
    });
  }

  return {
    get enabled() {
      return sink !== undefined;
    },

    async wrap<T>(toolName: string, args: Record<string, unknown>, exec: unknown, run: () => Promise<T>): Promise<T> {
      if (!sink) {
        // Injection normally covers a profile bundle that loads later; this
        // late lookup is the belt-and-braces path for lean/fake contexts.
        const late = serviceOf(ctx, 'abapWorkbench') as WorkbenchSink | undefined;
        if (late) attach(late);
      }
      if (!sink) return run();
      if (toolName === READ_TOOL) {
        const value = await run();
        try {
          await recordRead(args, exec, value);
        } catch (error) {
          warn(`abap-workbench: read capture failed: ${(error as Error).message}`);
        }
        return value;
      }
      if (!CHANGE_TOOLS.has(toolName)) return run();

      const capture = await prepareCapture(args, exec).catch((error: Error) => {
        warn(`abap-workbench: pre-edit capture failed for ${toolName}: ${error.message}`);
        return undefined;
      });
      const value = await run();
      if (capture) {
        try {
          await recordChange(capture, toolName, value, exec);
        } catch (error) {
          warn(`abap-workbench: post-edit capture failed for ${capture.name}: ${(error as Error).message}`);
        }
      }
      return value;
    },

    dispose() {
      detach?.();
    },
  };
}
