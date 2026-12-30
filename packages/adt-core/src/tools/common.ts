import { AdtError, type AdtClient, type AdtObjectRef } from '@nefevcore/abap-adt-protocol';
import type { AdtRegistry, RegistryDestination } from '../registry.js';
import type { LockLedger } from '../locks.js';
import type { DebuggerManager } from '../debugger.js';
import { resolveObject, resolvePackageName } from '../resolve.js';
import { AdtPolicyError } from '../policy.js';
import type { AdtPolicy } from '../policy.js';

/**
 * Policy pre-check for an explicitly-passed transport (shared by every tool
 * that accepts one): no transport → no check; otherwise the transport family
 * must be enabled and the exact number allowed. `objectName` (when given) is
 * included in the denial context to identify the object involved.
 */
export function assertExplicitTransport(
  policy: AdtPolicy,
  transport: string | undefined,
  toolName: string,
  objectName?: string,
): void {
  if (!transport) return;
  policy.assertTransportsEnabled(toolName);
  policy.assertTransportAllowed(transport, objectName ? `${toolName} (${objectName})` : toolName);
}

/**
 * Transport capability gates (docs/rfc-bridge-destination-plan.md §4.6).
 *
 * The ADT-over-RFC path (`SADT_REST_RFC_ENDPOINT`) runs every call as an
 * independent ADT session with no HTTP session behind it: an activation call
 * answers HTTP 200 while the inactive worklist was already drained by the
 * preceding UNLOCK — a silent no-op. Activation must therefore FAIL LOUDLY
 * on bridge destinations instead of reporting success; the same applies to
 * the debugger, which needs a session for breakpoints and long polling.
 */
export const TRANSPORT_ACTIVATE_UNSUPPORTED =
  '[TRANSPORT] RFC bridge 通道不支持激活：SADT_REST_RFC_ENDPOINT 无 HTTP 会话，激活调用会返回 200 但静默 no-op ' +
  '（对象已保存为 inactive）。改用 ICM HTTP 直连目的地执行 adt_activate，或对 PROG 使用直写路径';

export const TRANSPORT_DEBUGGER_UNSUPPORTED =
  '[TRANSPORT] RFC bridge 通道不支持调试器：调试会话依赖 HTTP 会话（断点、长轮询），' +
  'SADT_REST_RFC_ENDPOINT 每次调用独立会话。改用 ICM HTTP 直连目的地';

/** Hard-fail an explicit activation attempt on a transport that cannot activate. */
export function assertTransportCanActivate(entry: RegistryDestination): void {
  if (entry.transport === 'bridge' || !entry.capabilities.activate) {
    throw new AdtError(TRANSPORT_ACTIVATE_UNSUPPORTED);
  }
}

/** Hard-fail debugger tools on a transport without HTTP sessions. */
export function assertTransportDebugger(entry: RegistryDestination): void {
  if (entry.transport === 'bridge' || !entry.capabilities.debugger) {
    throw new AdtError(TRANSPORT_DEBUGGER_UNSUPPORTED);
  }
}

/**
 * Does this error mean "the backend profile does not expose the service"
 * (404/405 on the service endpoint)? A type predicate: inside the branch
 * `error` is narrowed to AdtError, so remedies can cite `error.status`.
 * Tools re-throw with their own remedy message when this is true — the
 * statuses alone are the shared fact.
 */
export function isAdtServiceUnavailable(error: unknown): error is AdtError {
  return error instanceof AdtError && (error.status === 404 || error.status === 405);
}

// --- ATC result fragments (adt_run_atc / adt_get_atc_result / adt_list_atc_runs) ---

/** One ATC finding as the tools report it (mapped from the protocol shape). */
export interface AtcFindingOutput {
  checkTitle: string;
  severity: string;
  message: string;
  objectName: string;
  uri?: string;
  line?: number;
  check?: string;
}

/** `findings` array schema shared by the ATC-reporting tools. */
export const ATC_FINDINGS_SCHEMA = {
  type: 'array',
  required: true,
  items: {
    type: 'object',
    additionalProperties: false,
    properties: {
      checkTitle: { type: 'string', required: true },
      severity: { type: 'string', required: true },
      message: { type: 'string', required: true },
      objectName: { type: 'string', required: true },
      uri: {
        type: 'string',
        description:
          'URI of the object the `line` refers to (often an include while objectName is the main program).',
      },
      line: { type: 'integer' },
      check: { type: 'string' },
    },
  },
} as const;

/** Severity-counts schema shared by the ATC-reporting tools. */
export const ATC_COUNTS_SCHEMA = {
  type: 'object',
  required: true,
  additionalProperties: false,
  properties: {
    INFO: { type: 'integer', required: true },
    WARNING: { type: 'integer', required: true },
    ERROR: { type: 'integer', required: true },
    CRITICAL: { type: 'integer', required: true },
    CATASTROPHIC: { type: 'integer', required: true },
  },
} as const;

/** P1–P4 aggregates schema shared by the ATC tools (list/run/result). */
export const ATC_AGGREGATES_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    priority1: { type: 'integer', required: true },
    priority2: { type: 'integer', required: true },
    priority3: { type: 'integer', required: true },
    priority4: { type: 'integer', required: true },
    failures: { type: 'integer', required: true },
  },
} as const;

/** Map a protocol ATC finding to the tools' output shape. */
export function atcFindingOutput(f: {
  checkTitle: string;
  severity: string;
  message: string;
  objectName: string;
  locationUri?: string;
  uri?: string;
  line?: number;
  check?: string;
}): AtcFindingOutput {
  return {
    checkTitle: f.checkTitle,
    severity: f.severity,
    message: f.message,
    objectName: f.objectName,
    uri: f.locationUri || f.uri || undefined,
    line: f.line,
    check: f.check,
  };
}

/**
 * Render ATC findings, making the include↔line mapping visible: backends
 * often report findings under the MAIN program name while `line` counts in
 * the INCLUDE — when the finding's URI names a different object, say so.
 */
export function renderAtcFindings(findings: AtcFindingOutput[]): string[] {
  return findings.map((f) => {
    const uriBase = f.uri ? f.uri.replace(/\/source\/main.*$/, '').split('/').pop()?.split('.')[0] : undefined;
    const inInclude = uriBase && uriBase.toUpperCase() !== f.objectName.toUpperCase() ? ` (in ${uriBase})` : '';
    return `- [${f.severity}] ${f.objectName}${inInclude}${f.line ? `:${f.line}` : ''} — ${f.checkTitle}: ${f.message}`;
  });
}

/** Render the P1–P4 aggregates suffix (empty when no aggregates are present). */
export function atcAggregatesSuffix(aggregates?: { priority1: number; priority2: number; priority3: number; priority4: number }): string {
  return aggregates
    ? ` (P1 ${aggregates.priority1}, P2 ${aggregates.priority2}, P3 ${aggregates.priority3}, P4 ${aggregates.priority4})`
    : '';
}

/** Parameter spec for the destination selector used by every tool. */
export const DESTINATION_PARAM = {
  destination: {
    type: 'string',
    description:
      'Destination name (configured in the plugin config). Omit to use the default destination.',
  },
} as const;

/**
 * Shared `objectUri` / `name` / `type` parameter specs. Every tool that takes
 * an existing object by reference spreads these into its `parameters`.
 */
export const OBJECT_REF_PARAMS = {
  objectUri: {
    type: 'string',
    description: 'Exact ADT object URI (from search/read results), e.g. /sap/bc/adt/oo/classes/zcl_demo.',
  },
  name: { type: 'string', description: 'Object name, e.g. ZCL_DEMO.' },
  type: { type: 'string', description: 'Object type (short or ADT form), e.g. CLAS, INTF, PROG, DDLS.' },
} as const;

/** Optional package hint used by the permission check of mutating tools. */
export const PACKAGE_HINT_PARAM = {
  packageName: {
    type: 'string',
    description:
      'Package of the object. Only consulted as a FALLBACK when the backend does not expose the package — ' +
      'the backend-reported package always wins for the permission check.',
  },
} as const;

/**
 * Shared `objects` array parameter for tools that process an object list
 * (activate, check, unit tests, ATC). Each entry is `{objectUri}` or
 * `{name, type}` — `name` is optional so a bare `objectUri` validates too.
 * Entries may carry `packageName` as a permission-check hint.
 * Bounded at MAX_OBJECT_LIST entries per call (audit P3).
 */
const MAX_OBJECT_LIST = 50;

export const OBJECTS_PARAM = {
  objects: {
    type: 'array',
    required: true,
    description:
      `Objects to process (1..${MAX_OBJECT_LIST} per call). Each entry: {objectUri} or {name, type}. ` +
      'Pass ALL related objects in ONE call — e.g. a PROG main program AND its includes (activation does ' +
      'not cascade to includes on most backends). Larger sets: split into consecutive calls.',
    items: {
      type: 'object',
      additionalProperties: false,

      properties: {
        objectUri: { type: 'string', description: 'Exact ADT object URI.' },
        name: { type: 'string', description: 'Object name (required unless objectUri is given).' },
        type: { type: 'string', description: 'Object type, e.g. CLAS, PROG, DDLS.' },
        packageName: {
          type: 'string',
          description: 'Optional package hint for the permission check (fallback only; backend-reported package wins).',
        },
      },
    },
  },
} as const;

/**
 * Validate a shared `objects` argument before fan-out (audit P3): an empty
 * list used to pass `required` and silently do nothing, and the list length
 * was unbounded — every entry fans out into backend requests.
 */
export function requireObjectList(
  args: Record<string, unknown>,
  toolName: string,
  max = MAX_OBJECT_LIST,
): Array<Record<string, unknown>> {
  const raw = args.objects;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error(`${toolName}: \`objects\` must contain at least one entry ({objectUri} or {name, type})`);
  }
  if (raw.length > max) {
    throw new Error(
      `${toolName}: \`objects\` lists ${raw.length} entries — split into multiple calls of at most ${max} ` +
        '(per-entry fan-out is unbounded otherwise)',
    );
  }
  return raw as Array<Record<string, unknown>>;
}

/**
 * Shared `objects` array parameter for tools that accept an explicit object
 * set as the alternative to `packageName` (export, release gate).
 */
export const NAME_TYPE_OBJECTS_PARAM = {
  objects: {
    type: 'array',
    description: 'Alternative: explicit objects to process. Each: {name, type}.',
    items: {
      type: 'object',
      additionalProperties: false,

      properties: {
        name: { type: 'string', required: true },
        type: { type: 'string' },
      },
    },
  },
} as const;

/** Version-feed entry metadata shared by adt_object_versions and
 *  adt_version_diff (each appends its own tail field). */
export const VERSION_FEED_META_PROPERTIES = {
  versionId: { type: 'string', required: true },
  author: { type: 'string' },
  updatedAt: { type: 'string' },
  title: { type: 'string' },
  transportRequest: { type: 'string' },
} as const;

/** Pull the destination param value out of raw args. */
export function destinationOf(args: Record<string, unknown>): string | undefined {
  return optStr(args['destination']);
}

/**
 * The session workspace directory of a tool execution
 * (`exec.agent.session.header.cwd` — the same seam dsh-tool-fs/bash/pwsh
 * use), falling back to undefined. Workspace-layer destination resolution
 * (see registry.ts `viewFor`) keys off this, so `adt_*` calls see the
 * `<cwd>/<host config dir>/destinations.yaml` of the session that made them.
 */
export function sessionCwd(exec: unknown): string | undefined {
  const agent = (exec as { agent?: { session?: { header?: { cwd?: unknown } } } } | undefined)?.agent;
  const cwd = agent?.session?.header?.cwd;
  return typeof cwd === 'string' && cwd.length > 0 ? cwd : undefined;
}

/** A raw arg as a non-empty string, else `undefined`. */
export function optStr(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** A raw arg TRIMMED to a non-empty value, else `undefined` — for user-typed
 *  free text (transport numbers, queries) where stray whitespace is noise.
 *  Unlike {@link optStr}, which does not trim. */
export function trimmedArgStr(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

/** Extract the `objectUri`/`name`/`type` reference args of a tool call. */
function objectRefArgs(args: Record<string, unknown>): {
  objectUri?: string;
  name?: string;
  type?: string;
} {
  return {
    objectUri: optStr(args.objectUri),
    name: optStr(args.name),
    type: optStr(args.type),
  };
}

/**
 * Resolve the object a tool call refers to: `objectUri` wins, otherwise
 * `name` (+ optional `type`) via search with exact-match preference.
 * Mutating tools pass `{ strict: true }` — a near-miss name with only fuzzy
 * search hits is then an error (listing the candidates) instead of silently
 * resolving to a different object (audit H2).
 */
export async function resolveToolObject(
  client: AdtClient,
  args: Record<string, unknown>,
  signal?: AbortSignal,
  options: { strict?: boolean; toolName?: string } = {},
): Promise<AdtObjectRef> {
  return resolveObject(client, objectRefArgs(args), { signal, ...options });
}

/**
 * Fail-closed permission gate for tools that modify an existing object
 * (write / edit / delete / activate): resolve the object's package (exact
 * backend search hit first; the caller's hint is only a fallback when the
 * backend exposes nothing) and assert the edit policy of the DESTINATION
 * the call targets. An undeterminable package is DENIED with an
 * AdtPolicyError naming the rule. Returns the resolved package name.
 */
export async function assertObjectEditable(
  destination: RegistryDestination,
  ref: AdtObjectRef,
  options: { toolName: string; packageHint?: string; signal?: AbortSignal },
): Promise<string> {
  const packageName = await resolvePackageName(destination.client, ref, options.packageHint, options.signal);
  if (!packageName) {
    throw new AdtPolicyError(
      'allowedPackages',
      `${options.toolName}: cannot determine the package of ${ref.name} for the permission check; ` +
        'pass `packageName` explicitly or read the object first',
    );
  }
  destination.policy.assertEditAllowed(packageName, options.toolName);
  return packageName;
}

/**
 * Clamp helper that never goes silent: returns the clamped value plus a note
 * describing the adjustment (empty when the request was within bounds), so
 * tools can surface the clamping in their output.
 */
export function clampWithNote(requested: number, min: number, max: number, label: string): { value: number; note?: string } {
  const value = Math.min(Math.max(Math.floor(requested), min), max);
  if (value === requested) return { value };
  return { value, note: `${label} clamped from ${requested} to ${value} (allowed ${min}..${max})` };
}

// --- Truncation wording (single source so the phrasing cannot drift) ---

/**
 * The sentence every capped answer owes its reader when the TOTAL is known:
 * name the parameter that lifts the cap, by its real name. A bounded answer
 * that does not say it was bounded reads as a clean verdict over a list read
 * in part.
 */
export function showingOfTotal(shown: number, total: number, param: string): string {
  return `showing ${shown} of ${total}; raise ${param} to see the rest`;
}

/**
 * The capped-answer sentence when counting the rest would cost another
 * request: promise less, deliberately — an invented total is worse than an
 * admitted one. `narrower` names how to ask a smaller question (a narrower
 * pattern, a shorter time window, a package filter…).
 */
export function showingUnknownTotal(shown: number, param: string, narrower: string): string {
  return `showing ${shown}, and there may be more; raise ${param}, or ${narrower}`;
}

/** Register-time helper: name a tool and give it the registry. */
export interface ToolDeps {
  /**
   * Destination registry. Read `registry.policy` at call time (NOT
   * destructured away): settings hot reload swaps the policy in place and a
   * captured reference would keep asserting against the stale one.
   */
  registry: AdtRegistry;
  /** Persistent lock ledger (see src/locks.ts). */
  ledger: LockLedger;
  /**
   * Plugin-level debugger session manager (see src/debugger.ts). Optional in
   * the type so lightweight harnesses work; the adt_debug_* tools require it
   * at registration time (they are useless without session state).
   */
  debugger?: DebuggerManager;
}

/** Render a simple text block. */
export function text(content: string): Array<{ type: 'text'; text: string }> {
  return [{ type: 'text', text: content }];
}

/**
 * Deep-strip `undefined` values so tool outputs pass the DSH lossless-JSON
 * boundary (the registry rejects any object property whose value is
 * `undefined`, because JSON has no representation for it). `null` is kept.
 */
export function deepCompact(value: unknown): unknown {
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) {
      const cleaned = deepCompact(item);
      if (cleaned !== undefined) out.push(cleaned);
    }
    return out;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const cleaned = deepCompact(item);
      if (cleaned !== undefined) out[key] = cleaned;
    }
    return out;
  }
  return value;
}
