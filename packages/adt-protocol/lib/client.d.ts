/**
 * ADT protocol client.
 *
 * Implements the wire protocol of the SAP ABAP Development Tools HTTP
 * service (`/sap/bc/adt`): session cookies, CSRF tokens, Basic auth, the
 * `application/vnd.sap.adt.*` media types, and the operations needed for
 * agent-driven development — search, read/write source, activate, check,
 * ABAP Unit (async runs), ATC (async runs), transports, packages and object
 * creation.
 *
 * Protocol facts are cross-checked against production open-source clients
 * (`@mcp-abap-adt/adt-clients`, `abap-adt-api`, `vscode_abap_remote_fs`) and
 * SAP's published BTP REST documentation; see docs/adt-protocol-notes.md.
 * The client is deliberately free of any SAP proprietary library: it speaks
 * the documented HTTP protocol directly and can talk to any ABAP front-end
 * server that exposes the ADT service (classic NetWeaver and ABAP Cloud).
 */
import { type XmlNode } from './xml.js';
import { type AdtCreateTableRequest } from './tableddl.js';
import { type AdtTextElements } from './textelements.js';
import type { AdtActivationResult, AdtAtcResult, AdtAtcRunSummary, AdtBatchRequestPart, AdtBatchResponsePart, AdtCheckResult, AdtCompatibilityGraph, AdtCreateObjectRequest, AdtCreateObjectResult, AdtCreateTableResult, AdtDebugBreakpoint, AdtDebugListenResult, AdtDebugStack, AdtDebugStepResult, AdtDebugVariable, AdtDestination, AdtDiscovery, AdtDumpDetail, AdtDumpSummary, AdtGenerator, AdtMessage, AdtNamedItem, AdtObjectRef, AdtObjectSearchHit, AdtObjectVersion, AdtObjectLockInfo, AdtRunResult, AdtSearchResult, AdtSource, AdtSourceSearchHit, AdtStructureChanges, AdtStructureData, AdtStructureKind, AdtStructureWriteResult, AdtSystemInfo, AdtTransport, AdtUnitRunResult, AdtWhereUsedResult, AdtDataPreview, AdtCdsAssociationList, AdtCdsAssociationNavigation, AdtGatewayErrorSummary, AdtGatewayErrorDetail, AdtAtcWorklistFinding, AdtAtcExemptionProposal, AdtAtcApproverCandidate, AdtQuickfixProposal, AdtQuickfixDelta, AdtCreatableType, AdtValidationResult } from './types.js';
/** Error raised for HTTP-level or protocol-level failures. */
export declare class AdtError extends Error {
    readonly status?: number | undefined;
    readonly adtMessages: AdtMessage[];
    readonly responseBody?: string | undefined;
    /**
     * The request left this process and the error cannot prove the
     * application server did NOT process it: a 504, a transport reset, an
     * abort or a deadline on a verb whose replay is not safe. Absent (`false`)
     * means the outcome is known — the system answered, or the request
     * provably never left. Whoever retries an `outcomeUnknown` failure reads
     * the object back first: the change may already be there.
     */
    readonly outcomeUnknown: boolean;
    constructor(message: string, status?: number | undefined, adtMessages?: AdtMessage[], responseBody?: string | undefined, 
    /**
     * The request left this process and the error cannot prove the
     * application server did NOT process it: a 504, a transport reset, an
     * abort or a deadline on a verb whose replay is not safe. Absent (`false`)
     * means the outcome is known — the system answered, or the request
     * provably never left. Whoever retries an `outcomeUnknown` failure reads
     * the object back first: the change may already be there.
     */
    outcomeUnknown?: boolean);
}
interface AdtRequestOptions {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
    /** Full path with query, e.g. `/sap/bc/adt/core/discovery`. */
    path: string;
    body?: string;
    accept?: string;
    contentType?: string;
    /** Extra headers. */
    headers?: Record<string, string>;
    /** Skip CSRF token handling (for the CSRF probe itself). */
    noCsrf?: boolean;
    /** Do not throw on error status; return the raw response. */
    raw?: boolean;
    timeoutMs?: number;
    /** Send `x-sap-adt-sessiontype: stateful` (write chains). */
    stateful?: boolean;
    /**
     * Cooperative cancellation, aborting the underlying fetch. The caller-owned
     * signal is linked with the per-request timeout controller: whichever fires
     * first aborts the request. An abort surfaces as an `AdtError` whose message
     * says `aborted`; a timeout as one that says `timed out`.
     */
    signal?: AbortSignal;
}
interface AdtResponse {
    status: number;
    headers: Headers;
    text: string;
}
/** Parse an ADT message list from `<...:message>` / `<exc:exception>` elements. */
export declare function parseAdtMessages(root: XmlNode): AdtMessage[];
export declare class AdtClient {
    readonly destination: AdtDestination;
    private readonly cookies;
    private csrfToken;
    /** Cached "/debugger/stack not available on this release" note (probed once). */
    private stackUnavailable?;
    /**
     * Requests in a row that ended in a REJECTED LOGON (HTTP 401) with no
     * authenticated answer in between.
     *
     * Basic authentication logs on with every request, so an agent retry loop
     * against an expired password is a row of failed logons — and SAP answers
     * those by locking the account (`login/fails_to_user_lock`). At
     * AUTH_FAILURE_LIMIT the destination stops sending until `ping()` re-arms it.
     *
     * Only a 401 the request could not recover from is counted, and any 2xx
     * resets the count: a stateful session that expired answers 401 on the write
     * too, and that one is recovered in-place by the session retry.
     */
    private authFailures;
    private readonly base;
    private readonly fetchImpl;
    /** Connection identifier sent as `sap-adt-connection-id` on every request. */
    private readonly connectionId;
    constructor(destination: AdtDestination, fetchImpl?: typeof fetch);
    /**
     * Absolute request URLs are tolerated ONLY when they are same-origin with
     * the destination: every request carries `Authorization` and the session
     * cookie, and backend-influenced URLs (version content URIs, search hits)
     * must never forward those credentials to a third-party host (audit M1).
     * fetch already strips credentials on cross-origin redirects; this closes
     * the initial-URL gap.
     */
    private buildUrl;
    private cookieHeader;
    private storeCookies;
    /** Base query parameters (client + language) merged with extras. */
    private baseQuery;
    /**
     * Perform one ADT request. State-changing requests transparently obtain and
     * attach the CSRF token; the request is retried once when the server
     * invalidates the session token (403 + CSRF hint or 401 on a write).
     */
    request(options: AdtRequestOptions): Promise<AdtResponse>;
    /** Fetch (and cache) the CSRF token via the standard discovery probe. */
    private ensureCsrfToken;
    /** Reset cached session state (cookies + CSRF). */
    resetSession(): void;
    /**
     * Count one rejected logon and return the error to throw; at the limit the
     * error says that the destination is now blocked.
     *
     * Not counted for a destination that sends no credentials: there a 401 is
     * the system's answer to an anonymous request, not a failed password, and no
     * account is at stake.
     */
    private noteAuthFailure;
    /** The refusal a blocked destination answers instead of sending anything. */
    private authBlockedError;
    /** Fetch the discovery document (AtomPub service doc; tolerant of simple XML).
     *
     * The destination's `sap-client`/`sap-language` ride along (audit P3):
     * multi-client systems answer discovery per client, and a client-less
     * probe could bind the session to the wrong client. */
    discover(options?: {
        signal?: AbortSignal;
    }): Promise<AdtDiscovery>;
    /**
     * System id / release / ABAP Cloud info.
     *
     * Prefers the structured `core/http/systeminformation` JSON endpoint (SID,
     * client, language, user); falls back to discovery feature flags when the
     * endpoint is unavailable.
     */
    systemInfo(options?: {
        signal?: AbortSignal;
    }): Promise<AdtSystemInfo>;
    /**
     * Quick search: objects by name/description and (where supported) full-text
     * source search. `operation` is `quickSearch` (default), `quickSearchSource`
     * or `objectSearch`.
     *
     * Real-world resilience: some backends (e.g. S/4HANA with limited search
     * providers) return HTTP 500 for `quickSearchSource`/`objectSearch`; this
     * method then retries with plain `quickSearch` and marks what it could not
     * deliver via the `note` field.
     */
    search(query: string, options?: {
        maxResults?: number;
        operation?: string;
        objectType?: string;
        packageName?: string;
        signal?: AbortSignal;
    }): Promise<AdtSearchResult>;
    /** Search only for objects (name/description), no source search. */
    searchObjects(query: string, options?: {
        maxResults?: number;
        objectType?: string;
        signal?: AbortSignal;
    }): Promise<AdtObjectSearchHit[]>;
    /** Full-text search inside ABAP sources (empty when unsupported). */
    searchSource(query: string, options?: {
        maxResults?: number;
        signal?: AbortSignal;
    }): Promise<AdtSourceSearchHit[]>;
    /**
     * Read the main source of an object by its ADT URI. `version` selects the
     * active or inactive representation (`?version=active|inactive`); without
     * it the backend returns the CURRENT source — the inactive version when
     * one exists, else the active one.
     */
    readSource(objectUri: string, options?: {
        version?: 'active' | 'inactive';
        signal?: AbortSignal;
    }): Promise<AdtSource>;
    /**
     * Write the main source of an object. The caller is expected to lock first
     * and pass the lock handle (from {@link lock}) as `lockHandle`.
     */
    writeSource(objectUri: string, source: string, options?: {
        lockHandle?: string;
        transport?: string;
        signal?: AbortSignal;
    }): Promise<void>;
    /**
     * Lock an object for editing. Returns the lock handle (required by write /
     * unlock) and the transport request the backend assigned (CORRNR).
     */
    lock(objectUri: string, options?: {
        signal?: AbortSignal;
    }): Promise<{
        handle: string;
        transport?: string;
    }>;
    /** Unlock an object previously locked with the given handle. */
    unlock(objectUri: string, handle: string, options?: {
        signal?: AbortSignal;
    }): Promise<void>;
    /**
     * Unlock with the given handle; when that fails with anything but 403 (or
     * no handle is known), retry WITHOUT a handle — some backends release the
     * lock on a bare `_action=UNLOCK` (same user), which lets `unlock_all`
     * clean residual locks whose handle was never returned (e.g. create-time
     * auto locks). A 403 (lock held by another user) is final and reported
     * as-is: a handle-less unlock cannot succeed there either.
     */
    unlockBestEffort(objectUri: string, handle?: string, options?: {
        signal?: AbortSignal;
    }): Promise<{
        released: boolean;
        note?: string;
    }>;
    /** Lock → write → unlock in one step (safe even if write fails). */
    updateSource(objectUri: string, source: string, options?: {
        transport?: string;
        unlock?: boolean;
        signal?: AbortSignal;
    }): Promise<void>;
    /**
     * Activate a list of objects. `checkOnly` performs a pre-audit (syntax
     * check) instead of activating. Note: activation failures are reported in
     * an HTTP 200 body as `chkl:messages` entries with type="E".
     */
    activate(objects: AdtObjectRef[], options?: {
        transport?: string;
        checkOnly?: boolean;
        signal?: AbortSignal;
    }): Promise<AdtActivationResult>;
    /** Syntax/consistency check via the check-run service (no activation). */
    check(objects: AdtObjectRef[], options?: {
        signal?: AbortSignal;
    }): Promise<AdtCheckResult>;
    /** Run ABAP Unit tests; polls the async run until completion. */
    runUnitTests(objects: AdtObjectRef[], options?: {
        timeoutMs?: number;
        signal?: AbortSignal;
    }): Promise<AdtUnitRunResult>;
    /**
     * Legacy synchronous ABAP Unit run (old backends, `POST
     * /abapunit/testruns`). The backend executes the run inside the POST and
     * answers with `aunit:runResult` — there is no run id and nothing to poll.
     */
    private runUnitTestsLegacy;
    /** Run ABAP Test Cockpit checks; polls the async run until completion. */
    runAtc(objects: AdtObjectRef[], options?: {
        variant?: string;
        timeoutMs?: number;
        signal?: AbortSignal;
    }): Promise<AdtAtcResult>;
    /**
     * List existing ATC runs (the results collection). Backends vary: many
     * require at least one filter (the logged-on user is sent as the default),
     * but subset implementations accept a PARAMETERLESS query only and reject
     * any filter with HTTP 400 — in that case the request is retried bare.
     */
    listAtcRuns(options?: {
        createdBy?: string;
        ageMin?: number;
        ageMax?: number;
        central?: boolean;
        active?: boolean;
        sysId?: string;
        contactPerson?: string;
        signal?: AbortSignal;
    }): Promise<AdtAtcRunSummary[]>;
    /**
     * Fetch one ATC run result by display id (checkstyle XML on on-prem
     * backends; the raw body is preserved when the format is unknown).
     */
    getAtcResult(displayId: string, options?: {
        includeExemptedFindings?: boolean;
        signal?: AbortSignal;
    }): Promise<AdtAtcResult>;
    /**
     * Fetch the ATC WORKLIST of one run — the finding form that carries the
     * quickfixInfo / checksum attributes the exemption flow needs as markerId
     * (the checkstyle result of getAtcResult does not carry them).
     */
    getAtcWorklist(displayId: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtAtcWorklistFinding[]>;
    /**
     * Prefill an ATC exemption request: GET the exemption proposal the backend
     * builds for a finding markerId (= the finding's quickfixInfo attribute
     * from the worklist form). Read-only.
     */
    getAtcExemptionProposal(markerId: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtAtcExemptionProposal>;
    /**
     * Submit an ATC exemption request. The markerId identifies the finding; the
     * prefilled proposal (from getAtcExemptionProposal) is amended with the
     * caller's approver / reason / justification / notify and posted back.
     */
    submitAtcExemption(markerId: string, proposalRaw: string, amendments: {
        approver?: string;
        reason?: string;
        justification?: string;
        notify?: 'never' | 'on_rejection' | 'always';
        signal?: AbortSignal;
    }): Promise<{
        severity?: string;
        message?: string;
    }>;
    /**
     * ATC customizing: exemption reasons and whether a justification is
     * mandatory — the metadata an agent needs before submitting an exemption.
     */
    getAtcCustomizing(options?: {
        signal?: AbortSignal;
    }): Promise<{
        reasons: Array<{
            id?: string;
            title?: string;
            justificationMandatory?: boolean;
        }>;
        properties: Record<string, string>;
    }>;
    /**
     * Exemption approver candidates — the system users feed (Atom). Names feed
     * the `approver` field of an exemption request.
     */
    listAtcApproverCandidates(options?: {
        signal?: AbortSignal;
    }): Promise<AdtAtcApproverCandidate[]>;
    /** List transport requests of the current user (or all users). */
    listTransports(options?: {
        allUsers?: boolean;
        category?: 'K' | 'C' | 'T';
        /** Restrict by release state. Semantic values: 'modifiable' (open requests,
         *  alias 'D'), 'released' (already published, aliases 'R'/'L'), 'all' (no
         *  filter). Semantic words are translated to the CTO letter codes before
         * they hit the wire ('modifiable'→'D', 'released'→'R') — subset backends
         * match the literal value and otherwise return zero rows. The client-side
         * filter always applies as a safety net. */
        status?: string;
        signal?: AbortSignal;
    }): Promise<AdtTransport[]>;
    /** Get one transport request incl. its items. */
    getTransport(number: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtTransport>;
    /**
     * Version history (Atom feed) of a source object. Each version carries the
     * transport request (or open task) it was saved into — a read-only way to
     * map objects to transports without locking. Numbers that resolve via
     * `getTransport` are requests; a version whose transport number does not
     * resolve is an open task of an unreleased request.
     */
    getVersions(objectUri: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtObjectVersion[]>;
    /**
     * Saved-but-inactive objects of the session (or a named user) — the
     * activation oracle (B8). REST: GET /activation/inactiveobjects; the body
     * is an adtcore:objectReferences list.
     */
    listInactiveObjects(options?: {
        user?: string;
        signal?: AbortSignal;
    }): Promise<AdtObjectRef[]>;
    /**
     * Format ABAP source with the server pretty printer (I7). REST: POST
     * /abapsource/prettyprinter with the source as text/plain; the answer is
     * the formatted text (verified on deloitte-kic S4C).
     */
    prettifySource(source: string, options?: {
        signal?: AbortSignal;
    }): Promise<string>;
    /**
     * Metadata attributes of an object without reading its source (D1). REST:
     * GET the object URI with the type-specific metadata media type. Returns
     * the adtcore attributes plus the packageRef name when present.
     */
    getObjectMetadata(objectUri: string, options?: {
        type?: string;
        signal?: AbortSignal;
    }): Promise<Record<string, string>>;
    /**
     * Element information at a source position (D6). REST: POST
     * /abapsource/codecompletion/elementinfo?uri=<uri>#start=<line>,<column>
     * with the source text as the body. Verified on deloitte-kic S4C: answers
     * an elementInfo document whose properties are key/value entries.
     */
    getElementInfoAt(objectUri: string, line: number, column: number, source: string, options?: {
        signal?: AbortSignal;
    }): Promise<{
        name?: string;
        type?: string;
        properties: Record<string, string>;
    }>;
    /** Element information by full name (e.g. `SFLIGHT.CARRID`) — D6. */
    getElementInfoByFullName(fullName: string, options?: {
        signal?: AbortSignal;
    }): Promise<{
        name?: string;
        type?: string;
        properties: Record<string, string>;
    }>;
    /**
     * CDS/DDL field-level element info (F3): GET `/sap/bc/adt/ddic/ddl/elementinfo`.
     *
     * `path` is the qualified `<entity-or-source>.<field>` form generated by the
     * DDL parser (e.g. `I_SALESORDERITEM.SalesOrder`, `ZADT_LHC_ROOT.Id`,
     * `zadt_lhc_tab.id`). A `$node…` path is rewritten to `DDDDL_HIERARCHY…` in
     * GET mode (the backend only knows the hierarchy node pseudo entity under
     * that name; `$node` paths are the POST-with-source face's spelling).
     *
     * The 5 optional CDS element-info flags are forwarded only when `true`:
     * `getFullTypeFieldInformation` (adds ddicBaseTable/ddicBaseTableField),
     * `getLabelTextsOfDataElementForFields`, `getTargetForAssociation`,
     * `getSecondaryObjects`, `getExtensionViews`.
     *
     * Real-system evidence (deloitte-kic, 2026-12-30): 200 + STOB/DOF /
     * TABL/DTF elementInfo; unknown fields answer 200 with empty properties.
     */
    ddlElementInfo(path: string, flags?: {
        getFullTypeFieldInformation?: boolean;
        getLabelTextsOfDataElementForFields?: boolean;
        getTargetForAssociation?: boolean;
        getSecondaryObjects?: boolean;
        getExtensionViews?: boolean;
    }, options?: {
        signal?: AbortSignal;
    }): Promise<{
        name?: string;
        type?: string;
        uri?: string;
        properties: Record<string, string>;
        documentation?: string;
    }>;
    /** ATC check variants (I1): nameditem list. Empty list is a valid answer. */
    listAtcVariants(options?: {
        signal?: AbortSignal;
    }): Promise<{
        total: number;
        variants: Array<{
            name: string;
            description?: string;
        }>;
    }>;
    /**
     * Language documentation (C9). The abap family answers GET with `query=`;
     * topic reads a listed topic. Other families (dcl/ddl/...) answer POST on
     * 7.5x backends — this method tries GET and retries POST on 405.
     */
    keywordDoc(options: {
        query: string;
        family?: string;
        topic?: string;
        language?: string;
        signal?: AbortSignal;
    }): Promise<{
        html: string;
        title?: string;
        family: string;
    }>;
    /**
     * Service binding types (F12): nameditem list whose items carry child
     * elements `name`, `description`, `data`. Verified on deloitte-kic S4C
     * (6 rows: INA, ODATA V2/V4, SQL).
     */
    listBindingTypes(options?: {
        signal?: AbortSignal;
    }): Promise<Array<{
        name: string;
        description?: string;
        data?: string;
    }>>;
    /**
     * Package creation value help (A28): `/sap/bc/adt/packages/valuehelps/<kind>`
     * namedItemList. Verified on deloitte-kic S4C: softwarecomponents (98 items),
     * transportlayers (1: SAP/VSD), applicationcomponents (0).
     */
    listPackageValueHelp(kind: 'softwarecomponents' | 'transportlayers' | 'applicationcomponents' | 'translationrelevances' | 'abaplanguageversions', options?: {
        signal?: AbortSignal;
    }): Promise<Array<{
        name: string;
        description?: string;
        data?: string;
    }>>;
    /**
     * Repository object generators (RAP UI/Web API services + business
     * configuration maintenance object): GET the generators Atom feed. Each
     * entry carries `…/repository/generator/{content,schema,uiconfig,…}` links
     * that {@link readGeneratorResource} fetches. Verified on deloitte-kic S4C
     * (2026-12-30): 3 entries — smbc, uiservice, webapiservice. The feed needs
     * `Accept: application/atom+xml;type=feed` (other accepts 406 there).
     */
    listGenerators(options?: {
        signal?: AbortSignal;
    }): Promise<AdtGenerator[]>;
    /**
     * Fetch one generator resource URL taken from the generators feed
     * (`content` / `schema` / `uiconfig`). `referencedObject` is sent as the
     * documented `{?referencedObject}` template parameter (real backends
     * require it for the content form: 400 `Parameter referencedObject could
     * not be found` when omitted).
     */
    readGeneratorResource(href: string, options?: {
        referencedObject?: string;
        signal?: AbortSignal;
    }): Promise<{
        contentType: string;
        bytes: number;
        text: string;
    }>;
    /**
     * ADT compatibility/feature graph: GET `/sap/bc/adt/compatibility/graph`
     * (not listed in discovery; verified on deloitte-kic 2026-12-30 — 207 nodes
     * and 105 edges, 32 KB). Answers "which optional backend features does this
     * system advertise" (nodes like `COM.SAP.ADT.COVERAGE / coverage`).
     */
    compatibilityGraph(options?: {
        signal?: AbortSignal;
    }): Promise<AdtCompatibilityGraph>;
    /**
     * Classification supported types (C12 helper): named-item list from
     * `/classifications/api/supportedTypes` (kic: 200, 18 type names such as
     * CLAS/TABL/DTEL). Read-only catalog.
     */
    listClassificationTypes(options?: {
        signal?: AbortSignal;
    }): Promise<AdtNamedItem[]>;
    /**
     * BDEF implementation-type values (F9/F10 helper): named-item list from
     * `/bo/behaviordefinitions/implementationtypevalues{?name}`. Without `name`
     * the backend returns the global values (kic: empty list); with `name` =
     * a CDS view entity suitable for a behavior definition (kic:
     * `I_SALESORDERITEM` → one row with data `Managed;Unmanaged`; an unsuitable
     * entity answers 422 ExceptionUnprocessableEntity).
     */
    listBdefImplementationTypes(entityName?: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtNamedItem[]>;
    /**
     * BDEF validation (F9): POST the saved behavior-definition source to
     * `/bo/behaviordefinitions/validation?objname=&description=&packagename=`.
     * Read-only dry run (no object is written). Verified on deloitte-kic S4C:
     * 200 with SEVERITY=OK; missing objname/description is a 400 naming the
     * missing parameter.
     */
    validateBdef(options: {
        name: string;
        description: string;
        packageName?: string;
        source: string;
        signal?: AbortSignal;
    }): Promise<{
        severity?: string;
        shortText?: string;
        longText?: string;
        ok: boolean;
    }>;
    /**
     * Read one service binding document (F13 read). The on-prem resource
     * rejects an Accept carrying `; charset=...` with 406 — send the bare
     * media type. Returns the raw XML plus the parsed srvb attributes.
     */
    readSrvb(name: string, options?: {
        signal?: AbortSignal;
    }): Promise<{
        name: string;
        xml: string;
        published?: string;
        bindingCreated?: string;
        allowedAction?: string;
    }>;
    /**
     * Create a service binding (SRVB) — the RAP binding document POST
     * (`businessservices/bindings`, servicebinding.v2+xml, REAL-SYSTEM
     * EVIDENCE deloitte-kic S4C 2026-12-30, ODATA V2). The binding starts
     * INACTIVE: activate it (`activate([{uri, type:'SRVB/SVB', name,
     * category:'SRVB'}])`) before the publish job accepts it — the job answers
     * "Service Binding <name> does not exist" for an inactive binding.
     */
    createSrvb(request: {
        name: string;
        description: string;
        language?: string;
        packageName: string;
        transport?: string;
        serviceDefinition: string;
        bindingType: 'ODATA_V2' | 'ODATA_V4';
        serviceVersion?: string;
    }, options?: {
        signal?: AbortSignal;
    }): Promise<{
        uri: string;
        name: string;
        transport?: string;
    }>;
    /**
     * Run the OData V2 publish / unpublish job of a service binding
     * (`/businessservices/odatav2/(un)publishjobs`). The job body is the
     * binding's `adtcore:objectReferences` document sent as
     * `application/vnd.sap.as+xml`; the answer is an asx StatusMessage
     * (SEVERITY OK/ERROR + SHORT_TEXT/LONG_TEXT) — a 200 can still carry
     * SEVERITY=ERROR, so callers must read `ok`, not the HTTP status.
     */
    publishSrvb(name: string, options: {
        action: 'publish' | 'unpublish';
        version?: string;
        signal?: AbortSignal;
    }): Promise<{
        severity: string;
        shortText: string;
        longText: string;
        ok: boolean;
    }>;
    /**
     * CDS dependency graph (F2): `GET /ddic/ddl/dependencies/graphdata?ddlsourceName=…`.
     * Accept `application/vnd.sap.adt.ddl.SQLDependencyModel.v3+xml`; returns the
     * raw elementInfo-tree XML (parsed in adt-core). Verified on deloitte-kic S4C
     * for classic CDS views; view entities ("define view entity") answer 400
     * "Dependencies can only be calculated for CDS views".
     */
    cdsDependencies(name: string, options?: {
        addMetrics?: boolean;
        signal?: AbortSignal;
    }): Promise<string>;
    /**
     * Arbitrary read-only GET under /sap/bc/adt (A4). Only GET is supported;
     * the caller (adt_call) enforces the path allowlist.
     */
    rawGet(path: string, options?: {
        accept?: string;
        signal?: AbortSignal;
    }): Promise<{
        status: number;
        contentType?: string;
        text: string;
    }>;
    /**
     * Find objects that reference or depend on the given object (where-used).
     * Hits the `/repository/informationsystem/usageReferences` collection with
     * the object URI. Parsing is tolerant of the `usagereferences:` prefix.
     */
    getWhereUsed(objectUri: string, options?: {
        enableAllTypes?: boolean;
        signal?: AbortSignal;
    }): Promise<AdtWhereUsedResult>;
    /** Preview rows of a DDIC entity (table/structure/view) or a CDS view. */
    dataPreview(name: string, kind: 'ddic' | 'cds', options?: {
        top?: number;
        signal?: AbortSignal;
    }): Promise<AdtDataPreview>;
    /** Execute a freestyle SQL SELECT via the data-preview API. */
    runSqlQuery(sql: string, options?: {
        top?: number;
        signal?: AbortSignal;
    }): Promise<AdtDataPreview>;
    /**
     * List the associations of a CDS view (the associationlist action of the
     * datapreview/cds collection — the metadata Eclipse shows when opening a
     * data preview with associations).
     */
    listCdsAssociations(entity: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtCdsAssociationList>;
    /**
     * Follow one association of a CDS view (the followassociation action):
     * returns the associated rows for the source entity.
     */
    followCdsAssociation(entity: string, association: string, options?: {
        top?: number;
        signal?: AbortSignal;
    }): Promise<AdtCdsAssociationNavigation>;
    /** Fetch the source of one object version by its content URI (from getVersions). */
    getVersionSource(contentUri: string, options?: {
        signal?: AbortSignal;
    }): Promise<string>;
    /** Best-effort read of an object's lock state via its metadata. */
    getObjectLock(objectUri: string, type?: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtObjectLockInfo>;
    /**
     * Try the transports relationship endpoints for lock state. Some backends
     * answer `GET {objectUri}/transports` (or the repository
     * `objectproperties/transports?uri=` collection) with LOCK_HANDLE / CORRNR
     * data; both are probed read-only and failures degrade silently.
     */
    private lockStateViaTransports;
    /** Release a transport request. */
    releaseTransport(number: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtTransport>;
    /**
     * List direct members of a package.
     *
     * Strategy: repository search filtered by `packageName` (works on all
     * backends that expose the search service); falls back to the node-structure
     * endpoint when the search route is unavailable. The node-structure route is
     * frequently disabled on hardened S/4HANA systems, hence the preference.
     */
    packageContent(packageName: string, options?: {
        maxResults?: number;
        signal?: AbortSignal;
    }): Promise<AdtObjectRef[]>;
    /**
     * Create a new ABAP development object using the type-specific collection
     * endpoints (e.g. `/sap/bc/adt/oo/classes` for classes) with namespaced
     * metadata XML and the `package` query parameter.
     */
    createObject(request: AdtCreateObjectRequest, options?: {
        signal?: AbortSignal;
    }): Promise<AdtCreateObjectResult>;
    /**
     * Create a DDIC table WITH fields in one flow (DDIC 2.0 DDL, the format the
     * ADT table editor itself uses): create via blueSource → lock → write the
     * generated `define table` DDL → unlock → activate. The DDL generator
     * (tableddl.ts) auto-adds the MANDT client key; vsp-verified semantics.
     *
     * Returns the generated DDL so callers can surface it, plus the activation
     * outcome — a table that did not activate does not exist for consumers.
     */
    createTable(request: AdtCreateTableRequest, options?: {
        signal?: AbortSignal;
    }): Promise<AdtCreateTableResult>;
    /**
     * Delete an object. Prefers the modern deletion service
     * (`POST /sap/bc/adt/deletion/delete`, response media type
     * `deletion.response.v1+xml`) and falls back to the legacy
     * `_action=DELETE` action on the object URI when the service is absent.
     */
    deleteObject(objectUri: string, options?: {
        transport?: string;
        signal?: AbortSignal;
    }): Promise<void>;
    /**
     * List runtime dumps (the ST22 feed). `from`/`to` are `YYYYMMDDHHMMSS`
     * timestamps; `user` filters by the session user; `top`/`skip` page the
     * feed (server-side `$top`/`$skip`).
     */
    listDumps(options?: {
        user?: string;
        from?: string;
        to?: string;
        top?: number;
        skip?: number;
        signal?: AbortSignal;
    }): Promise<AdtDumpSummary[]>;
    /**
     * Read one runtime dump. `view` selects the representation:
     *  - `default`   — structured XML (`runtime.dump.v1+xml`), parsed to sections
     *  - `summary`   — HTML summary (raw passthrough)
     *  - `formatted` — plain-text analysis view (raw passthrough)
     */
    getDump(dumpId: string, options?: {
        view?: 'default' | 'summary' | 'formatted';
        signal?: AbortSignal;
    }): Promise<AdtDumpDetail>;
    /**
     * List gateway error log entries (the Atom feed). Same $-style filter
     * dialect as the dumps feed, but the user filter attribute is `username`.
     */
    listGatewayErrors(options?: {
        user?: string;
        from?: string;
        to?: string;
        top?: number;
        skip?: number;
        signal?: AbortSignal;
    }): Promise<AdtGatewayErrorSummary[]>;
    /** Read one gateway error log entry in full (call stack, source, exceptions). */
    getGatewayError(errorType: string, transactionId: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtGatewayErrorDetail>;
    /**
     * Quickfix Step A — evaluate which quickfixes the backend offers at a
     * source position. `uri` is the object's source URI (…/source/main);
     * `line`/`column` are 1-based. The CURRENT source is the request body.
     */
    evaluateQuickfixes(uri: string, line: number, column: number, source: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtQuickfixProposal[]>;
    /**
     * Quickfix Step B — apply one proposal: returns text-replacement deltas the
     * CALLER applies locally and then saves (the service never writes). The
     * proposal handle and userContent come from {@link evaluateQuickfixes}.
     */
    applyQuickfix(proposal: AdtQuickfixProposal, objectUri: string, line: number, column: number, source: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtQuickfixDelta[]>;
    /**
     * The authoritative creatable-object-type catalog of this backend
     * (POST /repository/typestructure with an empty body).
     */
    listCreatableTypes(options?: {
        signal?: AbortSignal;
    }): Promise<AdtCreatableType[]>;
    /**
     * Validate an object creation BEFORE writing (the per-type `…/validation`
     * endpoints; query-param form). Returns the backend severity/message.
     */
    validateCreation(type: string, name: string, options?: {
        description?: string;
        packageName?: string;
        parentName?: string;
        /** CLAS/INTF (B1): behavior definition the behavior-pool class would implement. */
        behaviorDefinition?: string;
        /** CLAS/INTF (B1): superclass name (real backends validate it: unknown → 400 InvalidClifName). */
        superClass?: string;
        /** CLAS/INTF (B1): ABAP source template name (e.g. IF_BEHAVIOR_CLASS_GENERATION). */
        template?: string;
        signal?: AbortSignal;
    }): Promise<AdtValidationResult>;
    /** Shared console-run round trip of runProgram/runClass (stateful, 300s). */
    private runConsole;
    /**
     * Run an ABAP executable program (console output comes back as text).
     * Equivalent to F8 in ADT: the program runs synchronously in the session.
     */
    runProgram(programName: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtRunResult>;
    /**
     * Run a class that implements `if_oo_adt_classrun` — its `main( )` executes
     * and the `out->write( )` output comes back as text. The standard agent
     * pattern for "run logic and capture output without building a program".
     */
    runClass(className: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtRunResult>;
    /**
     * Execute several ADT requests in ONE HTTP round-trip via the `$batch`
     * multipart protocol (`POST /sap/bc/adt/$batch`). Every part carries an
     * embedded HTTP request (`GET/POST/PUT <path> HTTP/1.1`); the response is
     * a multipart with one embedded HTTP response per part, in order.
     *
     * The outer POST is state-changing (CSRF applies once, for all parts);
     * `sap-client`/`sap-language` are appended to every inner request path.
     */
    batch(parts: AdtBatchRequestPart[], options?: {
        signal?: AbortSignal;
    }): Promise<AdtBatchResponsePart[]>;
    /** Read the structured metadata of a DDIC object as typed JSON. */
    readStructure(objectUri: string, kind: AdtStructureKind, options?: {
        signal?: AbortSignal;
    }): Promise<AdtStructureData>;
    /**
     * Read-modify-write the structured metadata of a DDIC object: lock → GET
     * current XML → patch only the provided fields → PUT → unlock. The
     * optional `onLocked` hook runs right after the lock (with the backend
     * transport the lock assigned AND the lock handle) so callers can enforce
     * policy, register the lock in a ledger, or otherwise react BEFORE
     * anything is written — a throw rolls the lock back and propagates.
     */
    writeStructure(objectUri: string, kind: AdtStructureKind, changes: AdtStructureChanges, options?: {
        transport?: string;
        onLocked?: (assignedTransport: string | undefined, lockHandle: string | undefined) => void;
        signal?: AbortSignal;
    }): Promise<AdtStructureWriteResult>;
    /**
     * Register a debugger listener and WAIT for a debuggee (long-poll). The
     * request rides the STATEFUL session (`x-sap-adt-sessiontype` + the
     * `sap-contextid` cookie the backend sets): every follow-up debugger call
     * (steps, variables, stack) MUST go through the same client instance or the
     * backend answers 403 — the debug loop is bound to the HTTP session that
     * registered the listener (vsp field note).
     *
     * Empty response body = the wait window elapsed without a breakpoint hit.
     * A conflict (another debugger holds this user's session) is surfaced as
     * `conflict` instead of an error.
     */
    debuggerListen(options?: {
        user: string;
        terminalId: string;
        ideId: string;
        /** Server-side wait window in seconds (default 30, vsp uses 240). */
        timeoutSeconds?: number;
        signal?: AbortSignal;
    }): Promise<AdtDebugListenResult>;
    /** Read the listener registry of the backend (session status). */
    debuggerListenerStatus(options?: {
        user?: string;
        signal?: AbortSignal;
    }): Promise<{
        rawXml: string;
    }>;
    /**
     * Detach the listener (DELETE). Failures are swallowed by the CALLER-side
     * manager when the backend is already detached; here a backend error is an
     * error. Note: after a detach the session CANNOT be re-attached — a fresh
     * listen (with a fresh terminal id) is the only way back in.
     */
    debuggerDetach(options: {
        user: string;
        terminalId: string;
        ideId: string;
        signal?: AbortSignal;
    }): Promise<void>;
    /** Set an external (session-independent) line breakpoint; returns its id. */
    setDebugBreakpoint(options: {
        sourceUri: string;
        line: number;
        user: string;
        terminalId: string;
        ideId: string;
        signal?: AbortSignal;
    }): Promise<AdtDebugBreakpoint[]>;
    /** Delete a breakpoint by id (external scope). */
    deleteDebugBreakpoint(options: {
        id: string;
        user: string;
        terminalId: string;
        ideId: string;
        signal?: AbortSignal;
    }): Promise<void>;
    /** One debugger step (stepInto/stepOver/stepReturn/stepContinue/terminateDebuggee). */
    debuggerStep(options: {
        step: 'stepInto' | 'stepOver' | 'stepReturn' | 'stepContinue' | 'terminateDebuggee';
        signal?: AbortSignal;
    }): Promise<AdtDebugStepResult>;
    /** Read variable values of the stopped debuggee (POST method=getVariables). */
    debuggerVariables(options: {
        names: string[];
        signal?: AbortSignal;
    }): Promise<AdtDebugVariable[]>;
    /** Change one variable of the stopped debuggee (POST method=setVariableValue). */
    debuggerSetVariable(options: {
        name: string;
        value: string;
        signal?: AbortSignal;
    }): Promise<void>;
    /**
     * Read the call stack of the stopped debuggee. Backends before ~7.51 do not
     * expose the `/debugger/stack` resource at all (404, vsp pitfall) — the
     * fact is probed once per client and then answered locally, so every stack
     * call on such a system returns `{ unavailable: true }` with an explanation
     * instead of a raw 404.
     */
    debuggerStack(options?: {
        signal?: AbortSignal;
    }): Promise<AdtDebugStack & {
        unavailable?: boolean;
        note?: string;
    }>;
    /**
     * Read the text elements of a program (text symbols I, selection texts S,
     * list headings H) via the standard ADT textelements subsources. The wire
     * format is SAP's plain-text custom format (see textelements.ts); the
     * result is textpool-shaped rows (ID/KEY/ENTRY/LENGTH).
     *
     * A 404/405 on the service itself surfaces with guidance (restricted ADT
     * profiles may not expose it); a failing SUBSOURCE degrades to empty with
     * a note instead of failing the whole read.
     */
    readTextElements(programName: string, options?: {
        signal?: AbortSignal;
    }): Promise<AdtTextElements>;
    /**
     * Inner `$batch` request path: the client/language query parameters of the
     * destination are appended (once) so every embedded request executes in the
     * right session context, exactly like the outer request would carry them.
     */
    private innerBatchPath;
    /**
     * Lightweight reachability + auth probe — and the one way to re-arm the
     * logon breaker (see `authFailures`): a ping is a deliberate act and costs
     * exactly one logon attempt. It resets nothing else on purpose: a live debug
     * session rides this client's cookie jar.
     */
    ping(options?: {
        signal?: AbortSignal;
    }): Promise<{
        ok: boolean;
        status?: number;
        detail?: string;
    }>;
}
export {};
//# sourceMappingURL=client.d.ts.map