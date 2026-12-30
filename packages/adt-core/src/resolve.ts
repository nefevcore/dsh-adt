import type { AdtClient, AdtObjectRef, AdtObjectSearchHit } from '@nefevcore/abap-adt-protocol';

/**
 * Type → ADT object-type + URI-prefix mapping for the object types the tools
 * support directly. Short forms ("CLAS") and full forms ("CLAS/OC") both work.
 */
export const TYPE_MAP: Record<string, { type: string; uriPrefix: string; label: string }> = {
  CLAS: { type: 'CLAS/OC', uriPrefix: '/sap/bc/adt/oo/classes/', label: 'Class' },
  'CLAS/OC': { type: 'CLAS/OC', uriPrefix: '/sap/bc/adt/oo/classes/', label: 'Class' },
  INTF: { type: 'INTF/OI', uriPrefix: '/sap/bc/adt/oo/interfaces/', label: 'Interface' },
  'INTF/OI': { type: 'INTF/OI', uriPrefix: '/sap/bc/adt/oo/interfaces/', label: 'Interface' },
  PROG: { type: 'PROG/P', uriPrefix: '/sap/bc/adt/programs/programs/', label: 'Program' },
  'PROG/P': { type: 'PROG/P', uriPrefix: '/sap/bc/adt/programs/programs/', label: 'Program' },
  // REPT (textpool-bearing program object) resolves like PROG — the
  // textelements face is reached via adt_object_read {part:'textelements'}.
  REPT: { type: 'PROG/P', uriPrefix: '/sap/bc/adt/programs/programs/', label: 'Program' },
  INCL: { type: 'PROG/I', uriPrefix: '/sap/bc/adt/programs/includes/', label: 'Include' },
  'PROG/I': { type: 'PROG/I', uriPrefix: '/sap/bc/adt/programs/includes/', label: 'Include' },
  DDLS: { type: 'DDLS/DF', uriPrefix: '/sap/bc/adt/ddic/ddl/sources/', label: 'CDS Data Definition' },
  'DDLS/DF': { type: 'DDLS/DF', uriPrefix: '/sap/bc/adt/ddic/ddl/sources/', label: 'CDS Data Definition' },
  DDLX: { type: 'DDLX/EX', uriPrefix: '/sap/bc/adt/ddlx/sources/', label: 'CDS Metadata Extension' },
  'DDLX/EX': { type: 'DDLX/EX', uriPrefix: '/sap/bc/adt/ddlx/sources/', label: 'CDS Metadata Extension' },
  DCLS: { type: 'DCLS/DL', uriPrefix: '/sap/bc/adt/acm/dcl/sources/', label: 'CDS Access Control' },
  'DCLS/DL': { type: 'DCLS/DL', uriPrefix: '/sap/bc/adt/acm/dcl/sources/', label: 'CDS Access Control' },
  BDEF: { type: 'BDEF/BDO', uriPrefix: '/sap/bc/adt/bo/behaviordefinitions/', label: 'Behavior Definition' },
  'BDEF/BDO': { type: 'BDEF/BDO', uriPrefix: '/sap/bc/adt/bo/behaviordefinitions/', label: 'Behavior Definition' },
  DDLA: { type: 'DDLA/ADF', uriPrefix: '/sap/bc/adt/ddic/ddla/sources/', label: 'CDS Annotation Definition' },
  'DDLA/ADF': { type: 'DDLA/ADF', uriPrefix: '/sap/bc/adt/ddic/ddla/sources/', label: 'CDS Annotation Definition' },
  SRVB: { type: 'SRVB/VB', uriPrefix: '/sap/bc/adt/businessservices/bindings/', label: 'Service Binding' },
  'SRVB/VB': { type: 'SRVB/VB', uriPrefix: '/sap/bc/adt/businessservices/bindings/', label: 'Service Binding' },
  SRVD: { type: 'SRVD/SRV', uriPrefix: '/sap/bc/adt/ddic/srvd/sources/', label: 'Service Definition' },
  'SRVD/SRV': { type: 'SRVD/SRV', uriPrefix: '/sap/bc/adt/ddic/srvd/sources/', label: 'Service Definition' },
  FUNC: { type: 'FUGR/F', uriPrefix: '/sap/bc/adt/functions/groups/', label: 'Function Group' },
  'FUGR/F': { type: 'FUGR/F', uriPrefix: '/sap/bc/adt/functions/groups/', label: 'Function Group' },
  // A function MODULE (FUGR/FF) is a SUB-object: its URI carries the parent
  // group (/functions/groups/{group}/fmodules/{fm}) and the group name cannot
  // be derived from the FM name — resolve via search (see below).
  FM: { type: 'FUGR/FF', uriPrefix: '', label: 'Function Module' },
  'FUGR/FF': { type: 'FUGR/FF', uriPrefix: '', label: 'Function Module' },
  TABL: { type: 'TABL/DT', uriPrefix: '/sap/bc/adt/ddic/tables/', label: 'Table' },
  'TABL/DT': { type: 'TABL/DT', uriPrefix: '/sap/bc/adt/ddic/tables/', label: 'Table' },
  STRU: { type: 'STRU/DT', uriPrefix: '/sap/bc/adt/ddic/structures/', label: 'Structure' },
  'STRU/DT': { type: 'STRU/DT', uriPrefix: '/sap/bc/adt/ddic/structures/', label: 'Structure' },
  DOMA: { type: 'DOMA/DT', uriPrefix: '/sap/bc/adt/ddic/domains/', label: 'Domain' },
  'DOMA/DT': { type: 'DOMA/DT', uriPrefix: '/sap/bc/adt/ddic/domains/', label: 'Domain' },
  DTEL: { type: 'DTEL/DT', uriPrefix: '/sap/bc/adt/ddic/dataelements/', label: 'Data Element' },
  'DTEL/DT': { type: 'DTEL/DT', uriPrefix: '/sap/bc/adt/ddic/dataelements/', label: 'Data Element' },
  TTYP: { type: 'TTYP/DT', uriPrefix: '/sap/bc/adt/ddic/tabletypes/', label: 'Table Type' },
  'TTYP/DT': { type: 'TTYP/DT', uriPrefix: '/sap/bc/adt/ddic/tabletypes/', label: 'Table Type' },
  MSAG: { type: 'MSAG/N', uriPrefix: '/sap/bc/adt/messageclass/', label: 'Message Class' },
  'MSAG/N': { type: 'MSAG/N', uriPrefix: '/sap/bc/adt/messageclass/', label: 'Message Class' },
  DEVC: { type: 'DEVC/K', uriPrefix: '/sap/bc/adt/packages/', label: 'Package' },
  'DEVC/K': { type: 'DEVC/K', uriPrefix: '/sap/bc/adt/packages/', label: 'Package' },
  VIEW: { type: 'VIEW/DT', uriPrefix: '/sap/bc/adt/ddic/views/', label: 'View' },
  'VIEW/DT': { type: 'VIEW/DT', uriPrefix: '/sap/bc/adt/ddic/views/', label: 'View' },
};

export function normalizeType(type: string | undefined): { type: string; uriPrefix: string; label: string } {
  const key = (type ?? '').toUpperCase();
  return TYPE_MAP[key] ?? { type: key || 'CLAS/OC', uriPrefix: '', label: key || 'Object' };
}

/** Build an object reference from name + type (URI constructed by convention). */
export function refFromName(name: string, type?: string): AdtObjectRef {
  const t = normalizeType(type);
  const uri = t.uriPrefix
    ? `${t.uriPrefix}${name.toLowerCase()}`
    : `/sap/bc/adt/repository/objects/${name.toLowerCase()}`;
  return { uri, type: t.type, name: name.toUpperCase(), category: t.type.split('/')[0] };
}

/**
 * Options controlling how a model-supplied reference is resolved.
 */
interface ResolveOptions {
  maxResults?: number;
  signal?: AbortSignal;
  /**
   * Strict resolution for MUTATING tools (write/edit/delete/push/activate/
   * write_structure): without an explicit `objectUri`, a name that has no
   * EXACT search match is an error listing the top candidates — never a
   * silent fuzzy fallback onto a DIFFERENT object (which would then be
   * modified without a local snapshot, so the OCC conflict protection would
   * not apply either). Read-only tools keep the lenient fallback.
   */
  strict?: boolean;
  /** Tool name used to prefix strict-mode error messages. */
  toolName?: string;
}

/**
 * Resolve a model-supplied object reference to a concrete ADT object:
 *   - `objectUri` wins when given (must start with `/sap/bc/adt`).
 *   - otherwise `name` (+ optional `type`) is resolved: PROG-family types
 *     (PROG vs INCL) share one namespace but live under DIFFERENT URI
 *     prefixes (/programs/programs vs /programs/includes) — a bare name is
 *     resolved via an exact-name search so an include passed as type=PROG
 *     lands on its real URI instead of a 404. All other known types use the
 *     by-convention URI; unknown types fall back to search.
 */
export async function resolveObject(
  client: AdtClient,
  input: { objectUri?: string; name?: string; type?: string },
  options: ResolveOptions = {},
): Promise<AdtObjectRef> {
  const { maxResults = 10, signal, strict = false, toolName } = options;
  if (input.objectUri) {
    let uri = input.objectUri.startsWith('/sap/bc/adt')
      ? input.objectUri
      : `/sap/bc/adt${input.objectUri.startsWith('/') ? '' : '/'}${input.objectUri}`;
    // Agents frequently copy SOURCE-form URIs (…/source/main) from read/search
    // outputs; the OBJECT form is what every tool wants downstream.
    if (uri.endsWith('/source/main')) uri = uri.slice(0, -'/source/main'.length);
    const t = normalizeType(input.type);
    return { uri, type: t.type, name: input.name?.toUpperCase() ?? uri.split('/').pop() ?? '', category: t.type.split('/')[0] };
  }
  if (!input.name) throw new Error('adt: provide either `objectUri` or `name` (+ optional `type`)');
  const t = normalizeType(input.type);
  const name = input.name.toUpperCase();
  if (t.uriPrefix) {
    // Ambiguous program family: the caller cannot know from the name alone
    // whether the object is the main program (PROG/P) or an include (PROG/I)
    // — and agents routinely pass type=PROG for includes. Ask the search
    // index for the exact object and use ITS uri/type; fall back to the
    // by-convention URI when search is unavailable or finds nothing.
    if (t.type === 'PROG/P' || t.type === 'PROG/I' || t.type === 'FUGR/F' || t.type === 'FUGR/FF') {
      try {
        const hits = await client.searchObjects(name, { maxResults, signal });
        const exact = hits.find((h) => h.objectName.toUpperCase() === name);
        if (
          exact &&
          ((t.type === 'PROG/P' || t.type === 'PROG/I') && (exact.type === 'PROG/P' || exact.type === 'PROG/I') ||
            (t.type === 'FUGR/F' || t.type === 'FUGR/FF') && (exact.type === 'FUGR/F' || exact.type === 'FUGR/FF'))
        ) {
          return {
            uri: exact.uri,
            type: exact.type,
            name,
            category: exact.type.split('/')[0],
          };
        }
      } catch {
        // search unavailable → conventional URI below (FUGR/F only; FUGR/FF
        // has no name-derivable URI and falls through to search below).
      }
    }
    // FUGR family (container OR module): the search-exact branch above
    // already returned when the backend knew the object. A conventional URI
    // is worthless here — a function MODULE's URI carries its parent group
    // (/functions/groups/{group}/fmodules/{fm}, not derivable from the name),
    // and a GROUP hit by an FM-style name (agents pass type=FUNC for function
    // modules — ZFM_* vs ZFG_* never coincide) 404s as a fabricated group.
    // Fail with guidance instead of a guaranteed-404 URI.
    if (t.type === 'FUGR/F' || t.type === 'FUGR/FF') {
      throw new Error(
        `adt: no exact search match for '${name}' (type ${t.type}) — its URI depends on backend facts: ` +
          'a function module lives at /functions/groups/{parent}/fmodules/{fm} (the parent is not derivable from the name). ' +
          'Pass `objectUri` (from adt_search output) or the exact name of the group/module.',
      );
    }
    return { uri: `${t.uriPrefix}${name.toLowerCase()}`, type: t.type, name, category: t.type.split('/')[0] };
  }
  const hits = await client.searchObjects(name, { maxResults, signal });
  const exact = hits.find((h) => h.objectName.toUpperCase() === name);
  if (exact) {
    return {
      uri: exact.uri,
      type: exact.type || t.type,
      name: exact.objectName,
      category: exact.category,
    };
  }
  if (strict) {
    const candidates = hits
      .slice(0, 5)
      .map((h) => `  - ${h.objectName} (${h.type}${h.packageName ? `, package ${h.packageName}` : ''})`);
    throw new Error(
      `${toolName ? `${toolName}: ` : ''}object '${name}' has no exact match on the backend — mutating tools ` +
        'refuse fuzzy resolution (a near-miss name must not silently act on a different object).' +
        (candidates.length > 0
          ? ` Closest candidates:\n${candidates.join('\n')}\n`
          : ' No search hits at all. ') +
        'Pass `objectUri` (from adt_search / adt_read_object output) or the exact name (+ type).',
    );
  }
  const hit: AdtObjectSearchHit | undefined = hits[0];
  if (hit) {
    return {
      uri: hit.uri,
      type: hit.type || t.type,
      name: hit.objectName,
      category: hit.category,
    };
  }
  return refFromName(name, t.type);
}

/** Resolve a list of refs; one bad entry fails the whole call loudly. */
export async function resolveObjects(
  client: AdtClient,
  inputs: Array<{ objectUri?: string; name?: string; type?: string }>,
  signal?: AbortSignal,
  options: { strict?: boolean; toolName?: string } = {},
): Promise<AdtObjectRef[]> {
  const refs: AdtObjectRef[] = [];
  for (const input of inputs) {
    refs.push(await resolveObject(client, input, { signal, ...options }));
  }
  return refs;
}

/** How often the package lookup retries the (flaky) repository search. */
const PACKAGE_RESOLVE_ATTEMPTS = 3;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Best-effort package lookup for an existing object, used by the permission
 * policy before write/delete/activate. Order matters for security:
 *   1. an exact-name search hit carrying `packageName` (backend FACT) wins;
 *   2. the object's own metadata (`<adtcore:packageRef>`) — still a backend
 *      FACT, just from a different service, so it is used when the search
 *      route is unavailable or silent;
 *   3. the caller's `hint` is only a fallback for when the backend exposes
 *      nothing — never an override, or a policy-constrained agent could
 *      whitelist any object by claiming a friendly package (audit H1);
 *   4. `undefined` when none is available — callers must fail closed
 *      (deny) in that case.
 * A FUZZY hit's package is deliberately not used: it describes a different
 * object and would misattribute the policy check.
 */
export async function resolvePackageName(
  client: AdtClient,
  ref: AdtObjectRef,
  hint?: string,
  signal?: AbortSignal,
): Promise<string | undefined> {
  // 1) an exact-name search hit carrying `packageName` (backend FACT) wins.
  //    The repository search is the flakiest ADT service on a loaded system
  //    (503 / gateway HTML pages) and a single failure used to turn into a
  //    hard [POLICY] "cannot determine the package" denial — retry first.
  for (let attempt = 0; attempt < PACKAGE_RESOLVE_ATTEMPTS; attempt++) {
    try {
      const hits = await client.searchObjects(ref.name, { maxResults: 10, signal });
      const exact = hits.find((h) => h.objectName.toUpperCase() === ref.name.toUpperCase());
      if (exact?.packageName && exact.packageName.trim().length > 0) {
        return exact.packageName.toUpperCase();
      }
      break; // the search answered — there is no package fact to be had from it
    } catch {
      // search unavailable → retry, then fall through to the metadata probe
      if (signal?.aborted || attempt + 1 >= PACKAGE_RESOLVE_ATTEMPTS) break;
      await pause(300);
    }
  }
  // 2) the object's OWN metadata carries <adtcore:packageRef … name="…"> —
  //    authoritative, and independent of the search index.
  const fromMetadata = await packageFromObjectMetadata(client, ref, signal);
  if (fromMetadata) return fromMetadata;
  // 3) the caller's `hint` is only a fallback (see the ordering rationale).
  if (hint && hint.trim().length > 0) return hint.trim().toUpperCase();
  return undefined;
}

/**
 * Read the package straight off the object's metadata document. ADT object
 * GETs (source types and DDIC alike) carry
 * `<adtcore:packageRef adtcore:name="…">`, so this works even when the
 * search index is down — which is exactly when the policy gate used to deny.
 */
async function packageFromObjectMetadata(
  client: AdtClient,
  ref: AdtObjectRef,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const uri = ref.uri;
  if (!uri) return undefined;
  try {
    const res = await client.request({ path: uri, accept: 'application/xml, */*', signal });
    const match = /<(?:[\w.-]+:)?packageRef\b[^>]*?(?:[\w.-]+:)?name\s*=\s*"([^"]+)"/.exec(res.text);
    const name = match?.[1]?.trim();
    return name ? name.toUpperCase() : undefined;
  } catch {
    return undefined;
  }
}

/** Human-readable label for an object type code (best effort). */
export function typeLabel(type: string): string {
  const key = type.toUpperCase();
  if (TYPE_MAP[key]) return TYPE_MAP[key]!.label;
  return key;
}
