/**
 * ADT REST endpoint catalog.
 *
 * Every path is relative to the destination base URL and lives under the
 * standard ADT base path `/sap/bc/adt`. Media types follow SAP's
 * `application/vnd.sap.adt.*` / `application/vnd.sap.*` conventions. The
 * catalog is cross-checked against production open-source clients
 * (`@mcp-abap-adt/adt-clients`, `abap-adt-api`, `vscode_abap_remote_fs`) and
 * SAP's published BTP REST documentation.
 */

export const ADT_BASE = '/sap/bc/adt';

/** Query parameters shared by all ADT requests. */
export interface AdtQueryParams {
  client?: string;
  language?: string;
  [key: string]: string | number | boolean | undefined;
}

export const MEDIA = {
  /** A single object reference. */
  object: 'application/vnd.sap.adt.object.v1+xml',
  /** Activation request/response. */
  activation: 'application/vnd.sap.adt.activation+xml',
  /** Check run request. */
  checkObjects: 'application/vnd.sap.adt.checkobjects+xml',
  /** Check run result. */
  checkMessages: 'application/vnd.sap.adt.checkmessages+xml',
  /** ABAP Unit run request (official SAP_COM_0735 format). */
  abapUnitRun: 'application/vnd.sap.adt.api.abapunit.run.v1+xml',
  /** ABAP Unit run status. */
  abapUnitRunStatus: 'application/vnd.sap.adt.api.abapunit.run-status.v1+xml',
  /** ABAP Unit results (JUnit XML). */
  abapUnitResult: 'application/vnd.sap.adt.api.junit.run-result.v1+xml',
  /** ATC run parameters (start request). */
  atcRunParameters: 'application/vnd.sap.atc.run.parameters.v1+xml',
  /** ATC run / status. */
  atcRun: 'application/vnd.sap.atc.run.v1+xml',
  /** Transport request tree (list). */
  transportOrganizerTree: 'application/vnd.sap.adt.transportorganizertree.v1+xml',
  /** Single transport request. */
  transportOrganizer: 'application/vnd.sap.adt.transportorganizer.v1+xml',
  /** Repository node structure. */
  nodeStructure: 'application/vnd.sap.adt.repository.nodestructure.v1+xml',
  /** Lock result envelope. */
  lockResult: 'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result',
  /** Generic source (XML-wrapped). */
  source: 'application/vnd.sap.adt.source.v1+xml',
  /** Debugger variables request/response (ABAP XML). */
  debuggerVariables: 'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.debugger.Variables',
  /** Debugger debuggee/step/listener documents (ABAP XML / dbg namespace). */
  debugger: 'application/vnd.sap.as+xml',
} as const;

/** Build a query string from parameters (ADT style: repeated keys allowed). */
export function toQuery(params: AdtQueryParams | undefined): string {
  if (!params) return '';
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export const ENDPOINTS = {
  /** Service discovery — CSRF probe endpoint; lists every ADT service. */
  discovery: () => `${ADT_BASE}/core/discovery`,

  /** Quick object / source search. */
  search: (query: AdtQueryParams) =>
    `${ADT_BASE}/repository/informationsystem/search${toQuery(query)}`,

  /** Where-used references for an object (`?uri=` template). */
  whereUsed: (query?: AdtQueryParams) =>
    `${ADT_BASE}/repository/informationsystem/usageReferences${toQuery(query)}`,

  /** Data preview of a DDIC entity (table / structure / view). */
  dataPreviewDdic: (name: string, query?: AdtQueryParams) =>
    `${ADT_BASE}/datapreview/ddic/${encodeURIComponent(name)}${toQuery(query)}`,

  /** Data preview of a CDS view. */
  dataPreviewCds: (name: string, query?: AdtQueryParams) =>
    `${ADT_BASE}/datapreview/cds/${encodeURIComponent(name)}${toQuery(query)}`,

  /** Freestyle SQL data preview. */
  dataPreviewFreestyle: (query?: AdtQueryParams) =>
    `${ADT_BASE}/datapreview/freestyle${toQuery(query)}`,

  /** CDS associations of a data-preview entity (action=associationlist). */
  dataPreviewCdsAssociations: (query?: AdtQueryParams) =>
    `${ADT_BASE}/datapreview/cds${toQuery(query)}`,

  /** Follow one CDS association (action=followassociation). */
  dataPreviewCdsFollow: (query?: AdtQueryParams) =>
    `${ADT_BASE}/datapreview/cds${toQuery(query)}`,

  /** Repository node structure (package contents, tree browsing). */
  nodeStructure: (query?: AdtQueryParams) =>
    `${ADT_BASE}/repository/nodestructure${toQuery(query)}`,

  /** Activate a list of objects (POST + `method=activate`). */
  activation: (query?: AdtQueryParams) => `${ADT_BASE}/repository/activation${toQuery(query)}`,

  /**
   * Activation — compatibility path used by older / restricted backends
   * (e.g. abapGit-era "Compatibility" ADT profiles, NW 7.4x). The service is
   * registered under `/sap/bc/adt/activation` instead of
   * `/sap/bc/adt/repository/activation` there; the official Eclipse/VS Code
   * ADT client falls back to it automatically.
   */
  activationCompatibility: (query?: AdtQueryParams) => `${ADT_BASE}/activation${toQuery(query)}`,

  /** Check run (syntax / ATC reporters). */
  checkRuns: (query?: AdtQueryParams) => `${ADT_BASE}/checkruns${toQuery(query)}`,

  /** ABAP Unit run collection (start + poll). */
  unitRuns: (query?: AdtQueryParams) => `${ADT_BASE}/abapunit/runs${toQuery(query)}`,

  /** ABAP Unit results. */
  unitResults: (query?: AdtQueryParams) => `${ADT_BASE}/abapunit/results${toQuery(query)}`,

  /**
   * ABAP Unit run collection — legacy synchronous path (BASIS < 7.5x).
   *
   * Old / restricted backends never shipped the async run API: `POST
   * /abapunit/runs` is 404 there. They expose only `/abapunit/testruns`,
   * which executes the run synchronously and returns `aunit:runResult`
   * (namespace `http://www.sap.com/adt/aunit`) directly in the POST response
   * — no run id, no polling. Verified on a real NW 7.4x system (D01) and
   * matching the official Eclipse/VS Code ADT client, whose `com.sap.adt.abapunit`
   * bundle posts `aunit:runConfiguration` here with plain `application/xml`
   * (see `AbapUnitRequestContentHandlerV1`).
   */
  unitTestRunsLegacy: (query?: AdtQueryParams) => `${ADT_BASE}/abapunit/testruns${toQuery(query)}`,

  /** ATC run collection (start + poll). */
  atcRuns: (query?: AdtQueryParams) => `${ADT_BASE}/atc/runs${toQuery(query)}`,

  /** ATC results. */
  atcResults: (query?: AdtQueryParams) => `${ADT_BASE}/atc/results${toQuery(query)}`,

  /**
   * ATC worklist of one run — the finding form that carries quickfixInfo /
   * checksum attributes (the exemption markerId source; the checkstyle
   * results form does not carry them).
   */
  atcWorklist: (runId: string, query?: AdtQueryParams) =>
    `${ADT_BASE}/atc/worklists/${encodeURIComponent(runId)}${toQuery(query)}`,

  /** ATC exemption application form (GET prefill / POST submit; `markerId` = finding quickfixInfo). */
  atcExemptionsApply: (markerId: string, query?: AdtQueryParams) =>
    `${ADT_BASE}/atc/exemptions/apply${toQuery({ markerId, ...query })}`,

  /** ATC customizing (properties + exemption reasons). */
  atcCustomizing: (query?: AdtQueryParams) => `${ADT_BASE}/atc/customizing${toQuery(query)}`,

  /** System users (Atom feed) — exemption approver candidates. */
  systemUsers: (query?: AdtQueryParams) => `${ADT_BASE}/system/users${toQuery(query)}`,

  /**
   * Quickfix evaluation: POST with the current source as body, `uri` query
   * points at the object source incl. `#start=line,column`.
   */
  quickfixEvaluation: (query: AdtQueryParams) => `${ADT_BASE}/quickfixes/evaluation${toQuery(query)}`,

  /**
   * Repository type structure — the authoritative creatable-object-type
   * catalog (POST with an EMPTY body returns SEU_ADT_OBJECT_TYPE_DESCRIPTOR
   * rows incl. URI templates and per-type capabilities).
   */
  typeStructure: (query?: AdtQueryParams) => `${ADT_BASE}/repository/typestructure${toQuery(query)}`,

  /**
   * Per-type creation-validation endpoints (query params: objname /
   * description / objtype / packagename; FUGR children add fugrname).
   * "validate-only" is a separate endpoint per type — the create POST itself
   * has no dry-run parameter.
   */
  validationByType: {
    CLAS: (query?: AdtQueryParams) => `${ADT_BASE}/oo/validation/objectname${toQuery(query)}`,
    INTF: (query?: AdtQueryParams) => `${ADT_BASE}/oo/validation/objectname${toQuery(query)}`,
    PROG: (query?: AdtQueryParams) => `${ADT_BASE}/programs/validation${toQuery(query)}`,
    INCL: (query?: AdtQueryParams) => `${ADT_BASE}/programs/includes/validation${toQuery(query)}`,
    FUNC: (query?: AdtQueryParams) => `${ADT_BASE}/functions/groups/validation${toQuery(query)}`,
    FF: (query?: AdtQueryParams) => `${ADT_BASE}/functions/validation${toQuery(query)}`,
    TABL: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/tables/validation${toQuery(query)}`,
    STRU: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/structures/validation${toQuery(query)}`,
    DOMA: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/domains/validation${toQuery(query)}`,
    DTEL: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/dataelements/validation${toQuery(query)}`,
    TTYP: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/tabletypes/validation${toQuery(query)}`,
    VIEW: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/views/validation${toQuery(query)}`,
    ENQU: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/lockobjects/validation${toQuery(query)}`,
    SHLP: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/searchhelps/validation${toQuery(query)}`,
    TYPE: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/typegroups/validation${toQuery(query)}`,
    DDLS: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/ddl/validation${toQuery(query)}`,
    DCLS: (query?: AdtQueryParams) => `${ADT_BASE}/acm/dcl/validation${toQuery(query)}`,
    DDLX: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/ddlx/validation${toQuery(query)}`,
    BDEF: (query?: AdtQueryParams) => `${ADT_BASE}/bo/validation/behaviordefinition${toQuery(query)}`,
    SRVD: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/srvd/validation${toQuery(query)}`,
    MSAG: (query?: AdtQueryParams) => `${ADT_BASE}/messageclass/validation${toQuery(query)}`,
    DEVC: (query?: AdtQueryParams) => `${ADT_BASE}/packages/validation${toQuery(query)}`,
  },

  /** CTO transport requests of the current user / system. */
  transportRequests: (query?: AdtQueryParams) => `${ADT_BASE}/cts/transportrequests${toQuery(query)}`,

  /** Type-specific object creation endpoints (POST + `package` query param). */
  createByType: {
    CLAS: (query?: AdtQueryParams) => `${ADT_BASE}/oo/classes${toQuery(query)}`,
    INTF: (query?: AdtQueryParams) => `${ADT_BASE}/oo/interfaces${toQuery(query)}`,
    PROG: (query?: AdtQueryParams) => `${ADT_BASE}/programs/programs${toQuery(query)}`,
    /**
     * Function groups. REAL-SYSTEM EVIDENCE (deloitte-kic S4C gateway,
     * 2026-09-14): the gateway serves the collection AND the object/source
     * URIs under `/functions/groups` — the `/fugr` spelling 404s there.
     * (Both spellings exist in the wild; the official ADT Eclipse client
     * posts here as well.)
     */
    FUNC: (query?: AdtQueryParams) => `${ADT_BASE}/functions/groups${toQuery(query)}`,
    /**
     * CDS data definitions. REAL-SYSTEM EVIDENCE (deloitte-kic + impc-dev,
     * 2026-09-14): the collection and the object/source URIs live under
     * `/ddic/ddl/sources` — the shorter `/ddls/sources` spelling 404s on
     * these gateways. CT `application/vnd.sap.adt.ddlSource+xml` (NO v2 on
     * the real wire), body root `<ddl:ddlSource>`.
     */
    DDLS: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/ddl/sources${toQuery(query)}`,
    TABL: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/tables${toQuery(query)}`,
    STRU: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/structures${toQuery(query)}`,
    DOMA: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/domains${toQuery(query)}`,
    DTEL: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/dataelements${toQuery(query)}`,
    /**
     * Table types. REAL-SYSTEM EVIDENCE (both systems, 2026-09-14): the
     * CREATE media type is the SINGULAR `tabletype.v1+xml` (the collection
     * spelling `tabletypes.v2+xml` is the v2 metadata face).
     */
    TTYP: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/tabletypes${toQuery(query)}`,
    MSAG: (query?: AdtQueryParams) => `${ADT_BASE}/messageclass${toQuery(query)}`,
    DEVC: (query?: AdtQueryParams) => `${ADT_BASE}/packages${toQuery(query)}`,
    // --- P1/P3 additions, all real-system verified 2026-09-14 -------------
    /** CDS access control. CT dclSource.v1, body `<dcl:dclSource>`. */
    DCLS: (query?: AdtQueryParams) => `${ADT_BASE}/acm/dcl/sources${toQuery(query)}`,
    /** CDS metadata extension. CT ddic.ddlx.v1, body `<ddlxsources:ddlxSource>`. */
    DDLX: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/ddlx/sources${toQuery(query)}`,
    /**
     * RAP behavior definition. REAL-SYSTEM EVIDENCE (deloitte-kic): the
     * collection lives at `/bo/behaviordefinitions` (NOT `/bdef/sources`),
     * CT blues.v1, body `<blue:blueSource>`; object URIs follow the same
     * prefix.
     */
    BDEF: (query?: AdtQueryParams) => `${ADT_BASE}/bo/behaviordefinitions${toQuery(query)}`,
    /**
     * Service definition. CT ddic.srvd.v1; the source type rides as a BODY
     * attribute (`srvd:srvdSourceType="S"`), not a query param (the query
     * form 400s).
     */
    SRVD: (query?: AdtQueryParams) => `${ADT_BASE}/ddic/srvd/sources${toQuery(query)}`,
  },

  /** Modern deletion service (POST + `del:deletionRequest` body). */
  deletion: (query?: AdtQueryParams) => `${ADT_BASE}/deletion/delete${toQuery(query)}`,

  /** Runtime dumps feed (ST22 short-dump list; Atom feed, $-style paging). */
  runtimeDumps: (query?: AdtQueryParams) => `${ADT_BASE}/runtime/dumps${toQuery(query)}`,

  /** One runtime dump by id; `view` selects default/summary/formatted. */
  runtimeDump: (dumpId: string, view?: 'default' | 'summary' | 'formatted') =>
    `${ADT_BASE}/runtime/dump/${encodeURIComponent(dumpId)}${view === 'summary' ? '/summary' : view === 'formatted' ? '/formatted' : ''}`,

  /**
   * Gateway error log feed (Atom, `/sap/bc/adt/gw/errorlog`). Same $-style
   * filter/paging dialect as the runtime dumps; the user filter attribute is
   * `username` (NOT `user` as in the dumps feed).
   */
  gatewayErrorLog: (query?: AdtQueryParams) => `${ADT_BASE}/gw/errorlog${toQuery(query)}`,

  /** One gateway error log entry (`errorlog:errorEntry` XML detail). */
  gatewayErrorLogEntry: (errorType: string, errorId: string) =>
    `${ADT_BASE}/gw/errorlog/${encodeURIComponent(errorType)}/${encodeURIComponent(errorId)}`,

  /** Execute an ABAP executable program (console output as text/plain). */
  programRun: (programName: string) =>
    `${ADT_BASE}/programs/programrun/${encodeURIComponent(programName)}`,

  /** Execute an `if_oo_adt_classrun` class (console output as text/plain). */
  classRun: (className: string) => `${ADT_BASE}/oo/classrun/${encodeURIComponent(className)}`,

  /** Protocol-level `$batch` (multipart/mixed embedded HTTP requests). */
  batch: () => `${ADT_BASE}/$batch`,

  /** Debugger core resource (steps / variable access via `?method=`). */
  debugger: (query?: AdtQueryParams) => `${ADT_BASE}/debugger${toQuery(query)}`,

  /** Debugger listener registration (POST listen / GET status / DELETE detach). */
  debuggerListeners: (query?: AdtQueryParams) => `${ADT_BASE}/debugger/listeners${toQuery(query)}`,

  /** Debugger breakpoint collection (external scope). */
  debuggerBreakpoints: (query?: AdtQueryParams) => `${ADT_BASE}/debugger/breakpoints${toQuery(query)}`,

  /** One debugger breakpoint by id. */
  debuggerBreakpoint: (id: string, query?: AdtQueryParams) =>
    `${ADT_BASE}/debugger/breakpoints/${encodeURIComponent(id)}${toQuery(query)}`,

  /** Debugger call stack (absent on older backends, e.g. 7.50 → 404). */
  debuggerStack: (query?: AdtQueryParams) => `${ADT_BASE}/debugger/stack${toQuery(query)}`,

  /**
   * Textelements subsources of a program (plain-text custom format):
   * `symbols` (text symbols I), `selections` (selection texts S),
   * `headings` (list headings H).
   */
  textElements: (programName: string, subsource: 'symbols' | 'selections' | 'headings') =>
    `${ADT_BASE}/textelements/programs/${encodeURIComponent(programName)}/source/${subsource}`,

  // --- B0 additions (abap-atlas capability gap, 2026-12-30) -----------------

  /** Saved-but-inactive object list (B8). */
  inactiveObjects: (query?: AdtQueryParams) =>
    `${ADT_BASE}/activation/inactiveobjects${toQuery(query)}`,

  /** ABAP pretty printer (I7; POST source as text/plain, text/plain answer). */
  prettyPrinter: (query?: AdtQueryParams) => `${ADT_BASE}/abapsource/prettyprinter${toQuery(query)}`,

  /** Element information at a source position / by full name (D6; POST). */
  elementInfo: (query?: AdtQueryParams) =>
    `${ADT_BASE}/abapsource/codecompletion/elementinfo${toQuery(query)}`,

  /** ATC check variant list (I1; nameditem XML). */
  atcVariants: (query?: AdtQueryParams) => `${ADT_BASE}/atc/variants${toQuery(query)}`,

  /**
   * Language documentation (C9): abap/dcl/ddl/ddla/ddlx/dras `langu`
   * collections. The abap family answers GET with `query=`; the others are
   * POST-only on 7.5x backends.
   */
  keywordDoc: (family: string, query?: AdtQueryParams) =>
    `${ADT_BASE}/docu/${encodeURIComponent(family)}/langu${toQuery(query)}`,

  // --- B1 additions (RAP / service bindings / annotation definitions) -------

  /** Service binding types (F12; nameditem XML, `name`/`description`/`data` children). */
  bindingTypes: (query?: AdtQueryParams) =>
    `${ADT_BASE}/businessservices/bindings/bindingtypes${toQuery(query)}`,

  /** One service binding document (F13 read; `servicebinding.v2+xml`). */
  serviceBinding: (name: string, query?: AdtQueryParams) =>
    `${ADT_BASE}/businessservices/bindings/${encodeURIComponent(name.toLowerCase())}${toQuery(query)}`,

  /** BDEF validation (F9; POST saved source, query objname/description/packagename). */
  bdefValidation: (query?: AdtQueryParams) =>
    `${ADT_BASE}/bo/behaviordefinitions/validation${toQuery(query)}`,

  /**
   * Repository object generators feed (RAP / business-configuration wizards;
   * Atom feed, entries carry `…/repository/generator/{content,schema,uiconfig}`
   * links). Real-system evidence (deloitte-kic, 2026-12-30): 3 entries —
   * smbc, uiservice, webapiservice; requires `Accept: application/atom+xml;type=feed`.
   */
  repositoryGenerators: (query?: AdtQueryParams) =>
    `${ADT_BASE}/repository/generators${toQuery(query)}`,

  /**
   * BDEF implementation-type values (F9/F10 helper): named-item list
   * (`{?name}` = the CDS entity the behavior definition would be created for).
   * Template from the kic discovery document:
   * `/sap/bc/adt/bo/behaviordefinitions/implementationtypevalues{?name}`.
   */
  bdefImplementationTypes: (query?: AdtQueryParams) =>
    `${ADT_BASE}/bo/behaviordefinitions/implementationtypevalues${toQuery(query)}`,

  /**
   * ADT compatibility/feature graph (2026-12-30 endpoint inventory N1):
   * `<compatibility:graph>` with `<nodes><node nameSpace name/></nodes>` and
   * `<edges><edge isObligatory><sourceNode/><targetNode/></edge></edges>`.
   * Real-system evidence (deloitte-kic): 207 nodes / 105 edges, 32 KB.
   */
  compatibilityGraph: (query?: AdtQueryParams) =>
    `${ADT_BASE}/compatibility/graph${toQuery(query)}`,

  /**
   * Supported classification types (C12 helper): named-item list of the
   * object-type names the backend's classification API accepts. Real-system
   * evidence (deloitte-kic): 200, 18 items (BADI_DEF, CDS_STOB, CLAS, DOMA,
   * DTEL, FUNC, INTF, MSAG, SHLP, TABL, TTYP, TYPE, …).
   */
  classificationSupportedTypes: (query?: AdtQueryParams) =>
    `${ADT_BASE}/classifications/api/supportedTypes${toQuery(query)}`,

  /**
   * CDS/DDL field-level element information (F3; GET, no source body):
   * `/ddic/ddl/elementinfo?path=<entity-or-source>.<field>[&<5 flags>]`.
   * Real-system evidence (deloitte-kic, 2026-12-30): qualified paths such as
   * `I_SALESORDERITEM.SalesOrder`, `ZADT_LHC_ROOT.Id` and `zadt_lhc_tab.id`
   * answer a STOB/DOF / TABL/DTF elementInfo (key flag, data type/length,
   * data element, labels …). The hierarchy pseudo entity answers
   * `DDDDL_HIERARCHY.<field>` (the client rewrites `$node.<field>` to that
   * in GET mode); unknown fields answer 200 with empty properties.
   * POST-with-source mode is a different face and requires a `$node.`-prefixed
   * path (`Path does not start with $node` otherwise) — not used here.
   */
  ddlElementInfo: (query?: AdtQueryParams) =>
    `${ADT_BASE}/ddic/ddl/elementinfo${toQuery(query)}`,
} as const;

