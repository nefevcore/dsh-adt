/**
 * Core types for the ADT protocol client.
 *
 * These mirror the XML/JSON shapes exchanged with the ABAP backend's
 * `/sap/bc/adt` HTTP service. Only the shapes this client actually produces
 * or consumes are modeled.
 */

/** How the client authenticates against the ABAP front-end server. */
export type AdtAuth =
  | { type: 'basic'; username: string; password: string }
  | { type: 'none' };

/** A configured ABAP system the client can talk to. */
export interface AdtDestination {
  /** Stable identifier, used by tools and logs. */
  name: string;
  /** Scheme + host + port, e.g. `https://sap.example.com:443` or `http://host:8000`. */
  url: string;
  /** SAP client (mandant), e.g. `100`. */
  client?: string;
  /** Logon language, e.g. `EN`, `ZH`. */
  language?: string;
  auth: AdtAuth;
  /** Verify TLS certificates (default true). */
  strictSSL?: boolean;
  /** Per-request timeout in ms (default 60_000). */
  timeoutMs?: number;
  /** When true, the client is served by the local mock server (testing/demo). */
  mock?: boolean;
}

/** A reference to one ABAP development object on the server. */
export interface AdtObjectRef {
  /** ADT object URI, e.g. `/sap/bc/adt/oo/classes/zcl_demo`. */
  uri: string;
  /** Object type name as known to ADT, e.g. `CLAS/OC`. */
  type: string;
  /** Object name, e.g. `ZCL_DEMO`. */
  name: string;
  /** Technical category used by activation, e.g. `DDLS`, `CLAS`. */
  category?: string;
  /** Parent (for includes/main variants). */
  parentUri?: string;
}

/** Result of the `/core/discovery` service. */
export interface AdtDiscovery {
  /** Service collection links advertised by the backend. */
  services: AdtServiceLink[];
  /** Backend feature flags (ABAP Cloud vs classic). */
  features: Record<string, string>;
}

export interface AdtServiceLink {
  /** Relative path of the service, e.g. `/sap/bc/adt/repository/informationsystem`. */
  href: string;
  /** Media type the service speaks. */
  mediaType: string;
  /** Short description, when present. */
  description?: string;
}

/** One link of an object-generator Atom entry (rel URI + href + media type). */
export interface AdtGeneratorLink {
  rel: string;
  href: string;
  type?: string;
}

/** One repository object generator from the generators Atom feed. */
export interface AdtGenerator {
  /** Generator id, e.g. `uiservice`, `webapiservice`, `smbc`. */
  id: string;
  title?: string;
  summary?: string;
  /** `src` of the entry's generator content element (usually the id). */
  contentSrc?: string;
  links: AdtGeneratorLink[];
}

/** One row of a `namedItemList` response (name + optional description/data). */
export interface AdtNamedItem {
  name: string;
  description?: string;
  data?: string;
}

/** One node of the ADT compatibility graph. */
export interface AdtCompatibilityNode {
  namespace: string;
  name: string;
}

/** One directed edge of the ADT compatibility graph (`from`/`to` = `namespace:name`). */
export interface AdtCompatibilityEdge {
  from: string;
  to: string;
  obligatory?: boolean;
}

/** The ADT compatibility/feature graph (`/sap/bc/adt/compatibility/graph`). */
export interface AdtCompatibilityGraph {
  nodes: AdtCompatibilityNode[];
  edges: AdtCompatibilityEdge[];
}

/** One hit of an object search. */
export interface AdtObjectSearchHit {
  objectName: string;
  description: string;
  type: string;
  /** Human readable type label, e.g. `Class (Class Pool)`. */
  typeLabel: string;
  /** Parent package name, when reported. */
  packageName?: string;
  /** URI usable with `readSource`. */
  uri: string;
  /** Optional technical category. */
  category?: string;
  /** When true, the object is a "main" variant (e.g. class main include). */
  mainProgram?: boolean;
  /** Master language when reported. */
  masterLanguage?: string;
  /** Responsible / owner when reported. */
  responsible?: string;
  /** Timestamp of last change when reported. */
  changedAt?: string;
  /** The user that last changed the object, when reported. */
  changedBy?: string;
}

/** A full-text source search hit. */
export interface AdtSourceSearchHit {
  objectName: string;
  type: string;
  uri: string;
  /** One-line excerpt around the match. */
  line: string;
  /** Line number of the match (1-based). */
  lineNumber?: number;
}

export interface AdtSearchResult {
  /** Number of hits actually returned. */
  count: number;
  /** Quick-search raw text used. */
  query: string;
  /** Object name hits. */
  objects: AdtObjectSearchHit[];
  /** Full-text source hits. */
  sources: AdtSourceSearchHit[];
  /** Set when the backend degraded the requested operation (e.g. source
   * search unsupported) — callers should surface this to the user. */
  note?: string;
}

/** Metadata block of a read object (property list). */
export interface AdtObjectProperty {
  key: string;
  value: string;
}

/** One entry of an ADT object version-history feed (Atom). */
export interface AdtObjectVersion {
  /** Version id from the feed entry (e.g. `00000`). */
  versionId: string;
  /** User who saved this version, when reported. */
  author?: string;
  /** ISO timestamp of the version, when reported. */
  updatedAt?: string;
  /** Version title (usually the transport request/task description). */
  title?: string;
  /** Content URI of the version source. */
  contentUri?: string;
  /** Transport request (or open task) the version was saved into. */
  transportRequest?: string;
  /** Description of that transport request/task. */
  transportDescription?: string;
}

/** One where-used reference: an object that references/depends on the queried object. */
export interface AdtWhereUsedReference {
  name: string;
  type: string;
  /** Object URI of the referencing object. */
  uri: string;
  /** Package of the referencing object, when reported. */
  packageName?: string;
  /** Responsible user, when reported. */
  responsible?: string;
  /** Free-text usage info, when reported. */
  usageInformation?: string;
}

export interface AdtWhereUsedResult {
  /** The queried object URI. */
  objectUri: string;
  totalReferences: number;
  references: AdtWhereUsedReference[];
}

/** Column metadata of a data-preview result. */
export interface AdtDataPreviewColumn {
  name: string;
  type: string;
  description?: string;
  length?: number;
}

export interface AdtDataPreview {
  /** Entity (table / CDS view) or the SQL query that was previewed. */
  name: string;
  totalRows: number;
  queryExecutionTime?: number;
  columns: AdtDataPreviewColumn[];
  /** Row-major values (column name → string/null). */
  rows: Array<Record<string, string | null>>;
  /** Raw XML excerpt when parsing was only partial. */
  rawXml?: string;
}

/** One CDS association of a data-preview entity (associationlist action). */
export interface AdtCdsAssociation {
  /** Association name as used in path expressions (e.g. `_Booking`). */
  name: string;
  /** Target entity name (fully qualified when the backend sends it so). */
  target?: string;
  /** Association cardinality text as reported (e.g. `1..*`). */
  cardinality?: string;
}

/** Result of listing a CDS entity's associations. */
export interface AdtCdsAssociationList {
  entity: string;
  associations: AdtCdsAssociation[];
}

/** Result of following one association (the navigation action returns a
 *  data-preview table of the target, scoped to the source row). */
export interface AdtCdsAssociationNavigation extends AdtDataPreview {
  /** The association that was followed (e.g. `_Booking`). */
  association: string;
  /** The source entity the navigation started from. */
  source: string;
}

// ---------------------------------------------------------------------------
// Debugger (standard ADT REST debugger, /sap/bc/adt/debugger/*)
// ---------------------------------------------------------------------------

/** One debugger breakpoint as the backend reports it. */
export interface AdtDebugBreakpoint {
  id: string;
  /** ADT source URI the breakpoint points at. */
  uri: string;
  /** 1-based line within that source. */
  line?: number;
  kind?: string;
}

/** A debuggee caught by a listener (listen response; `STPDA_DEBUGGEE`). */
export interface AdtDebuggee {
  id: string;
  user?: string;
  client?: string;
  /** Program / include / line where the debuggee stopped. */
  program?: string;
  include?: string;
  line?: number;
  kind?: string;
  appServer?: string;
  systemId?: string;
  rfcDest?: string;
  isAttachable?: boolean;
}

/** One call-stack entry of a stopped debuggee. */
export interface AdtDebugStackEntry {
  stackPosition: number;
  programName?: string;
  includeName?: string;
  line?: number;
  eventType?: string;
  eventName?: string;
  uri?: string;
}

/** The call stack of a stopped debuggee. */
export interface AdtDebugStack {
  entries: AdtDebugStackEntry[];
  /** Index of the debug cursor into `entries`, when reported. */
  cursorIndex?: number;
  serverName?: string;
}

/** One variable value inside a stopped debuggee. */
export interface AdtDebugVariable {
  /** Variable name (request and response key). */
  name: string;
  value?: string;
  declaredTypeName?: string;
  actualTypeName?: string;
  kind?: string;
  technicalType?: string;
  length?: number;
  tableLines?: number;
  readOnly?: boolean;
  isValueIncomplete?: boolean;
  isException?: boolean;
}

/** State after a debugger step or breakpoint hit (`dbg:step`). */
export interface AdtDebugStepResult {
  step: string;
  debugSessionId?: string;
  program?: string;
  include?: string;
  line?: number;
  isSteppingPossible?: boolean;
  isTerminationPossible?: boolean;
  isDebuggeeChanged?: boolean;
  isPostMortem?: boolean;
  serverName?: string;
  reachedBreakpoints: AdtDebugBreakpoint[];
  /** Raw body excerpt for diagnostics. */
  rawXml?: string;
}

/** Result of a debugger listen call (long-poll). */
export interface AdtDebugListenResult {
  /** A debuggee was caught and is now stopped in this session. */
  debuggee?: AdtDebuggee;
  /** No breakpoint was hit inside the wait window. */
  timedOut: boolean;
  /** Another debugger holds this user's session (listener conflict). */
  conflict?: string;
  /** Raw body excerpt for diagnostics. */
  rawXml?: string;
}

/** Lock state of an object, when the backend exposes it. */
export interface AdtObjectLockInfo {
  /** True/False when the backend reports a lock; undefined when not exposed. */
  locked: boolean | undefined;
  /** Lock owner user, when reported. */
  lockedBy?: string;
  /** Transport request the lock is assigned to, when reported. */
  transport?: string;
  /** Human note (e.g. why the state is unknown). */
  note?: string;
}

/** Raw source read from the backend. */
export interface AdtSource {
  /** The source text (UTF-8, CRLF-normalized to LF). */
  source: string;
  /** ADT media type of the source, e.g. `application/vnd.sap.adt.abapsource.v1+xml`. */
  mediaType: string;
  /** Object URI the source belongs to. */
  uri: string;
  /** Extra properties reported by the backend (e.g. changedAt, responsible). */
  properties: AdtObjectProperty[];
  /** Indented full XML of the wrapper when the response is the XML-wrapped form. */
  rawXml?: string;
}

/** Result of an activation request. */
export interface AdtActivationResult {
  /** `true` when every object activated without errors. */
  success: boolean;
  /** Per-object outcome. */
  items: AdtActivationItem[];
}

/** Result of the one-step table creation (create → DDL write → activate). */
export interface AdtCreateTableResult {
  uri: string;
  name: string;
  /** `true` only when the activation succeeded — an inactive table does not exist for consumers. */
  activated: boolean;
  /** The generated DDIC 2.0 DDL source (transparency: callers see the wire format). */
  ddlSource: string;
  /** Transport the create was recorded into (explicit or backend-assigned). */
  transport?: string;
  /** Activation problems (syntax/consistency errors) when not activated. */
  messages: AdtMessage[];
}

export interface AdtActivationItem {
  uri: string;
  type: string;
  name: string;
  /** `ACTIVATED`, `SKIPPED`, `ERROR`, ... */
  status: string;
  /** Human-readable message. */
  message?: string;
  /** Message type: `E` error, `W` warning, `S` success, `I` info. */
  severity?: string;
  /** Syntax-check messages attached to this object (type E blocks activation). */
  syntaxErrors: AdtMessage[];
}

export interface AdtMessage {
  severity: 'E' | 'W' | 'I' | 'S' | 'A';
  /** Short message text. */
  text: string;
  /** Message id, e.g. `CL_MESSAGE_HELPER=>...`. */
  id?: string;
  /** Line number in the source, 1-based. */
  line?: number;
  /** Offset within the line. */
  offset?: number;
  /** Error code, e.g. `CM001`. */
  code?: string;
  /** Long text, when present. */
  longText?: string;
}

export type AdtTestStatus =
  | 'PASSED'
  | 'FAILED'
  | 'SKIPPED'
  | 'ERROR'
  | 'ABORTED'
  | 'IN_PROGRESS'
  | 'DISABLED';

/** One ABAP Unit test method result. */
export interface AdtUnitTestMethod {
  className: string;
  methodName: string;
  status: AdtTestStatus;
  /** Runtime in milliseconds. */
  durationMs: number;
  /** Failure message, when failed. */
  message?: string;
  /** Stack / long text, when failed. */
  longText?: string;
  /** Position info, when reported. */
  line?: number;
  offset?: number;
}

/** Result of one executed unit test class. */
export interface AdtUnitTestClass {
  className: string;
  status: AdtTestStatus;
  /** Executed tests in this class. */
  tests: AdtUnitTestMethod[];
}

/** Full ABAP Unit run result. */
export interface AdtUnitRunResult {
  success: boolean;
  overall: 'SUCCESS' | 'FAILED' | 'ABORTED';
  /** Number of executed test methods. */
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  errors: number;
  durationMs: number;
  classes: AdtUnitTestClass[];
}

export type AdtAtcSeverity = 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL' | 'CATASTROPHIC';

/** One entry of the ATC results collection (`GET /atc/results`). */
export interface AdtAtcRunSummary {
  /** Result display id (usable with {@link getAtcResult}). */
  displayId: string;
  /** Run title, e.g. `External Request 14.08.2026 07:28:28`. */
  title?: string;
  /** ATC check variant used for the run. */
  checkVariant?: string;
  /** Creation timestamp, when reported. */
  createdAt?: string;
  /** User who created/triggered the run, when reported. */
  createdBy?: string;
  /** Run state, when reported. */
  status?: string;
  /** Kind: `central` (central check) vs local, when reported. */
  kind?: string;
  /** Finding aggregates (priorities 1-4 + failures), when reported. */
  aggregates?: AdtAtcAggregates;
  /** Any additional attributes the backend reports. */
  attributes: Record<string, string>;
}

/** ATC finding severity counts for one run. */
export interface AdtAtcAggregates {
  /** Priority 1 (very critical) findings. */
  priority1: number;
  /** Priority 2 (critical) findings. */
  priority2: number;
  /** Priority 3 (warning) findings. */
  priority3: number;
  /** Priority 4 (info) findings. */
  priority4: number;
  /** Failed checks. */
  failures: number;
}

/** One ATC finding. */
export interface AdtAtcFinding {
  check: string;
  /** ATC check title, e.g. `Performence` → human readable. */
  checkTitle: string;
  severity: AdtAtcSeverity;
  message: string;
  /** Object the finding belongs to. Real backends often nest ALL findings of
   * a program (incl. its includes) under the MAIN program name. */
  objectName: string;
  uri: string;
  /** URI part of the finding's `location` attribute (before `#start=…`) —
   * points at the exact object/include the line number refers to, which may
   * differ from `objectName` (e.g. an include of the main program). */
  locationUri?: string;
  line?: number;
  offset?: number;
  /** ATC check variant message id. */
  messageId?: string;
  /** Long text of the finding. */
  longText?: string;
}

/** ATC run result. */
export interface AdtAtcResult {
  success: boolean;
  /** `true` when no findings above INFO. */
  clean: boolean;
  findings: AdtAtcFinding[];
  /** Counts by severity. */
  counts: Record<AdtAtcSeverity, number>;
  /** Run duration in ms. */
  durationMs: number;
  /** The ATC variant used. */
  variant?: string;
  /** `true` when the run was executed asynchronously and results are partial. */
  async?: boolean;
  /** Result display id this result belongs to (when fetched by id). */
  displayId?: string;
  /** Run title, when the result body reports it. */
  title?: string;
  /** Check variant the run used. */
  checkVariant?: string;
  /** Aggregated finding counts for the run. */
  aggregates?: AdtAtcAggregates;
  /** Raw response body, kept when the format is not checkstyle XML. */
  rawXml?: string;
}

/** One transport request (CTO request). */
export interface AdtTransport {
  /** Request number, e.g. `S4HK900001`. */
  number: string;
  description: string;
  /** `N` new, `M` modifiable, `R` released, `L` locked... */
  status: string;
  /** `K` workbench (development/repair), `C` customizing, `T` transport of copies... */
  category: string;
  owner: string;
  /** System id. */
  system: string;
  client: string;
  /** Creation timestamp. */
  createdAt?: string;
  /** RFC destination of the target system when released. */
  target?: string;
  /** `false` when the request is released. */
  modifiable: boolean;
  /** Request task items, when requested. */
  items?: AdtTransportItem[];
}

export interface AdtTransportItem {
  uri: string;
  type: string;
  name: string;
  description: string;
  /** `I` insert / add, `D` delete... */
  action: string;
}

/** Syntax check result (reuses activation messages). */
export interface AdtCheckResult {
  success: boolean;
  messages: AdtMessage[];
}

/** System information summary. */
export interface AdtSystemInfo {
  destination: string;
  /** ABAP system id, e.g. `S4H`. */
  systemId: string;
  /** SAP release, e.g. `757`. */
  release: string;
  /** Detailed SAP_BASIS release. */
  basisRelease?: string;
  /** Whether the system advertises ABAP Cloud features. */
  abapCloud: boolean;
  /** Feature flags from discovery. */
  features: Record<string, string>;
  /** Number of advertised services. */
  serviceCount: number;
  /** Logged-on user (from the systeminformation endpoint, when available). */
  userName?: string;
  /** SAP client in use. */
  client?: string;
  /** Logon language. */
  language?: string;
}

/** Object types understood by the create service. (`PACK` was removed — it
 * had no create endpoint and could only ever fail; packages are created as
 * DEVC. Audit P3.) The DDIC/CDS/RAP additions below carry the wire forms
 * verified on deloitte-kic + impc-dev (2026-09-14, scripts/verify-*). */
export type AdtCreatableObjectType =
  | 'CLAS' // class
  | 'INTF' // interface
  | 'PROG' // program
  | 'FUNC' // function group
  | 'DDLS' // CDS view (view entity)
  | 'DCLS' // CDS access control
  | 'DDLX' // CDS metadata extension
  | 'BDEF' // RAP behavior definition
  | 'SRVD' // service definition
  | 'TABL' // table
  | 'STRU' // structure
  | 'DOMA' // domain
  | 'DTEL' // data element
  | 'TTYP' // table type
  | 'MSAG' // message class
  | 'DEVC'; // development package

export interface AdtCreateObjectRequest {
  destination: string;
  type: AdtCreatableObjectType;
  name: string;
  description: string;
  /** Package (development package / $TMP for local objects). */
  packageName: string;
  /** For CLAS: `separable` (global class) or `include`. */
  subclass?: string;
  /** For CLAS: use the default (global class) when true. */
  defaultValues?: boolean;
  /**
   * For CLAS: create a RAP behavior-pool class (`class:category="behaviorPool"`)
   * whose root entity is this BDEF (`<class:rootEntityRef adtcore:name=…
   * adtcore:type="BDEF/BDO" adtcore:uri="/sap/bc/adt/bo/behaviordefinitions/<lower>"/>`).
   */
  behaviorDefinition?: string;
  /** Transport request when a package requires one. */
  transport?: string;
  /** Additional properties passed to the create dialog service. */
  properties?: Record<string, string>;
}

export interface AdtCreateObjectResult {
  /** `true` when the object was created. */
  success: boolean;
  /** The created object reference. */
  object?: AdtObjectRef;
  /** URI of the newly created object. */
  uri?: string;
  /**
   * Transport the create was recorded into: the explicitly-passed one, or the
   * CORRNR the backend reported in the response when it auto-assigned a task
   * (audit M7 — callers should policy-check this).
   */
  transport?: string;
  /** Messages (e.g. warnings). */
  messages: AdtMessage[];
}

// ---------------------------------------------------------------------------
// Runtime dumps (ST22 short-dump analysis)
// ---------------------------------------------------------------------------

/** One entry of the runtime-dumps Atom feed. */
export interface AdtDumpSummary {
  /** Compound dump id (datetime + host + sysid + instance + user + seq). */
  id: string;
  /** Short dump type, e.g. `UNCAUGHT_EXCEPTION`, `TIMEOUT`. */
  title: string;
  /** Dump category (e.g. `ABAP Programming Error`). */
  category?: string;
  /** User whose session produced the dump. */
  user?: string;
  /** Creation timestamp (ISO when the backend provides one). */
  updatedAt?: string;
  /** Host / instance, when exposed by the feed. */
  host?: string;
}

/** Full dump detail (parsed from the structured XML view). */
export interface AdtDumpDetail {
  id: string;
  /** Section heading, e.g. `Runtime Errors: UNCAUGHT_EXCEPTION`. */
  title?: string;
  /** Named sections extracted from the dump (error analysis, system info, …). */
  sections: Array<{ name: string; value: string }>;
  /** Raw body when the view is `formatted` / `summary`. */
  raw?: string;
  view: 'default' | 'summary' | 'formatted';
}

// ---------------------------------------------------------------------------
// Gateway error log (/sap/bc/adt/gw/errorlog)
// ---------------------------------------------------------------------------

/** One entry of the gateway error log Atom feed. */
export interface AdtGatewayErrorSummary {
  /** Error category, e.g. `ICF` / `CRM` — part of the detail URL. */
  type: string;
  /** Short error text (the Atom `title`). */
  shortText: string;
  /** Transaction id (the Atom `id`) — part of the detail URL. */
  transactionId: string;
  /** Package the error originated in. */
  package?: string;
  /** Application component. */
  applicationComponent?: string;
  /** Timestamp (Atom `updated`). */
  dateTime?: string;
  /** User whose request produced the error. */
  user?: string;
  /** Client of the failing request. */
  client?: string;
  /** Kind of the failing request (e.g. `READ`/`WRITE`, metadata fetch). */
  requestKind?: string;
}

/** Full gateway error log detail (`errorlog:errorEntry` XML). */
export interface AdtGatewayErrorDetail {
  type: string;
  transactionId: string;
  shortText: string;
  package?: string;
  applicationComponent?: string;
  dateTime?: string;
  user?: string;
  client?: string;
  requestKind?: string;
  /** The failing ICF/OData service. */
  serviceInfo?: {
    namespace?: string;
    serviceName?: string;
    serviceVersion?: string;
    groupId?: string;
    serviceRepository?: string;
    destination?: string;
  };
  /** Error context: long info text plus raised exceptions. */
  errorInfo?: string;
  exceptions: Array<{ type?: string; text?: string; raiseLocation?: string }>;
  /** Source excerpt around the error line (line content + isError markers). */
  sourceLines: Array<{ number?: number; content: string; isError?: boolean }>;
  errorLine?: number;
  /** ABAP call stack of the failing request. */
  callStack: Array<{ number?: number; event?: string; program?: string; name?: string; line?: number }>;
}

// ---------------------------------------------------------------------------
// Quickfixes (ADT quickfix service)
// ---------------------------------------------------------------------------

/** One quickfix proposal from an evaluation (Step A of the quickfix protocol). */
export interface AdtQuickfixProposal {
  /** Handle for the apply step (an ADT URI under /sap/bc/adt/quickfixes). */
  uri: string;
  /** Short proposal label. */
  name?: string;
  /** Human-readable description (HTML-entity decoded). */
  description?: string;
  /** Opaque userContent echoed back verbatim on apply. */
  userContent?: string;
}

/** One text replacement delta of an applied quickfix (Step B result). */
export interface AdtQuickfixDelta {
  /** Object the delta belongs to (usually the evaluated object). */
  uri?: string;
  /** Range start `line,column` (1-based; from the objectReference fragment). */
  start?: string;
  /** Range end `line,column` (1-based, inclusive). */
  end?: string;
  /** Replacement text for the range. */
  content: string;
}

// ---------------------------------------------------------------------------
// Creatable object types (repository typestructure + per-type validation)
// ---------------------------------------------------------------------------

/** One creatable object type from the repository type structure. */
export interface AdtCreatableType {
  /** Agent-facing type code (e.g. `PROG/P`). */
  objectType: string;
  /** Human label. */
  label?: string;
  /** Category group. */
  category?: string;
  /** Max object name length. */
  nameMaxLength?: number;
  /** Parent object type (sub-objects), if any. */
  parentObjectType?: string;
  /** URI template with a `%s` placeholder for the parent name. */
  uriTemplate?: string;
  /** Actions the backend supports for the type (create/validate/…). */
  capabilities?: string[];
}

/** Result of a per-type creation validation. */
export interface AdtValidationResult {
  /** `ERROR` / `WARNING` / `INFO` severity word, or the CHECK_RESULT code. */
  severity?: string;
  /** Message text. */
  shortText?: string;
  /** Convenience verdict (false when the create would be rejected). */
  ok?: boolean;
}

// ---------------------------------------------------------------------------
// ATC exemptions
// ---------------------------------------------------------------------------

/** One finding of the ATC worklist form (carries the exemption markerId). */
export interface AdtAtcWorklistFinding {
  /** Exemption markerId — the finding's quickfixInfo attribute. */
  quickfixInfo?: string;
  /** Finding checksum (echoed in exemption proposals). */
  checksum?: string;
  /** Check id / title. */
  checkId?: string;
  checkTitle?: string;
  /** Priority word (P1..P4 / ERROR…). */
  priority?: string;
  /** Object the finding belongs to (name/type/uri as reported). */
  objectName?: string;
  objectType?: string;
  uri?: string;
  /** Message text. */
  message?: string;
}

/** Prefilled exemption proposal (the GET form of /atc/exemptions/apply). */
export interface AdtAtcExemptionProposal {
  /** The finding the markerId resolved to (check id, priority, checksum…). */
  finding?: {
    checkId?: string;
    checkTitle?: string;
    priority?: string;
    checksum?: string;
    quickfixInfo?: string;
  };
  /** Package of the finding. */
  package?: string;
  /** Proposed approver. */
  approver?: string;
  /** Default reason code (FPOS / OTHR). */
  reason?: string;
  /** Restriction defaults (this finding vs. range of findings). */
  restriction?: {
    thisFindingEnabled?: boolean;
    rangeOfFindingsEnabled?: boolean;
    restrictByObject?: string;
    restrictByPackage?: string;
    restrictByCheck?: string;
  };
  /** Raw XML (the submit step echoes most of it back). */
  raw: string;
}

/** Approver candidate from the system users feed. */
export interface AdtAtcApproverCandidate {
  name: string;
  title?: string;
}

// ---------------------------------------------------------------------------
// Program / class execution
// ---------------------------------------------------------------------------

/** Result of running an executable program or an `if_oo_adt_classrun` class. */
export interface AdtRunResult {
  /** What was executed. */
  kind: 'PROG' | 'CLAS';
  name: string;
  /** Console output (the run's `out->write` / `WRITE` lines). */
  output: string;
  /** HTTP status of the run request (200 on success). */
  status: number;
}

// ---------------------------------------------------------------------------
// Protocol-level $batch
// ---------------------------------------------------------------------------

/** One embedded request of a `$batch` multipart call. */
export interface AdtBatchRequestPart {
  method: 'GET' | 'POST' | 'PUT';
  /** Path under the ADT base, e.g. `/sap/bc/adt/oo/classes/zcl_demo/source/main`. */
  path: string;
  /** Request body (writes). */
  body?: string;
  /** Content-Type of the body (writes). */
  contentType?: string;
  /** Accept header for the embedded response. */
  accept?: string;
}

/** One embedded response of a `$batch` multipart call. */
export interface AdtBatchResponsePart {
  index: number;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  /** Response body (XML / plain text). */
  body: string;
  /** Content-Type reported by the embedded response. */
  contentType?: string;
}

// ---------------------------------------------------------------------------
// Structured metadata editing (MSAG / DOMA / DTEL / TTYP)
// ---------------------------------------------------------------------------

/** Object kinds with a structured (metadata XML) editor. */
export type AdtStructureKind = 'MSAG' | 'DOMA' | 'DTEL' | 'TTYP';

/** One message of a message class (MSAG). */
export interface AdtMessageClassMessage {
  /** Message number, `'001'` … `'999'`. */
  number: string;
  /** Message text (may contain `&1`-style placeholders). */
  text: string;
  selfExplanatory?: boolean;
}

/** One fixed value of a domain (DOMA). */
export interface AdtDomainFixedValue {
  low: string;
  high?: string;
  description?: string;
}

/** Header fields shared by every structured kind. */
export interface AdtStructureBase {
  kind: AdtStructureKind;
  name: string;
  description?: string;
  packageName?: string;
  masterLanguage?: string;
  responsible?: string;
}

/** Parsed structured metadata, one variant per kind. */
export type AdtStructureData = AdtStructureBase &
  (
    | {
        kind: 'MSAG';
        messages: AdtMessageClassMessage[];
      }
    | {
        kind: 'DOMA';
        /** Technical properties (dataType, length, decimals, …). */
        properties: Record<string, string>;
        fixedValues: AdtDomainFixedValue[];
      }
    | {
        kind: 'DTEL';
        properties: Record<string, string>;
        /** Short / medium / long / heading texts. */
        labels: Record<string, string>;
      }
    | {
        kind: 'TTYP';
        properties: Record<string, string>;
      }
  );

/** Changes to apply to a structured object (all fields optional). */
export interface AdtStructureChanges {
  description?: string;
  /** MSAG: full replacement message list (numbers not listed are deleted). */
  messages?: AdtMessageClassMessage[];
  /** DOMA/DTEL/TTYP: scalar technical properties to patch. */
  properties?: Record<string, string | number | boolean>;
  /** DOMA: full replacement fixed-value list. */
  fixedValues?: AdtDomainFixedValue[];
  /** DTEL: label texts to patch (shortText / mediumText / longText / heading). */
  labels?: Record<string, string>;
}

/** Result of a structured write (lock → patch → PUT → unlock). */
export interface AdtStructureWriteResult {
  success: boolean;
  /** Effective structured state after the write. */
  data: AdtStructureData;
  /** Transport the backend assigned (lock CORRNR), when any. */
  transport?: string;
  /** `false` when the final unlock FAILED — the backend lock is still held. */
  unlocked?: boolean;
}
