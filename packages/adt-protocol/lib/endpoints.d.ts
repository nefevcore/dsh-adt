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
export declare const ADT_BASE = "/sap/bc/adt";
/** Query parameters shared by all ADT requests. */
export interface AdtQueryParams {
    client?: string;
    language?: string;
    [key: string]: string | number | boolean | undefined;
}
export declare const MEDIA: {
    /** A single object reference. */
    readonly object: "application/vnd.sap.adt.object.v1+xml";
    /** Activation request/response. */
    readonly activation: "application/vnd.sap.adt.activation+xml";
    /** Check run request. */
    readonly checkObjects: "application/vnd.sap.adt.checkobjects+xml";
    /** Check run result. */
    readonly checkMessages: "application/vnd.sap.adt.checkmessages+xml";
    /** ABAP Unit run request (official SAP_COM_0735 format). */
    readonly abapUnitRun: "application/vnd.sap.adt.api.abapunit.run.v1+xml";
    /** ABAP Unit run status. */
    readonly abapUnitRunStatus: "application/vnd.sap.adt.api.abapunit.run-status.v1+xml";
    /** ABAP Unit results (JUnit XML). */
    readonly abapUnitResult: "application/vnd.sap.adt.api.junit.run-result.v1+xml";
    /** ATC run parameters (start request). */
    readonly atcRunParameters: "application/vnd.sap.atc.run.parameters.v1+xml";
    /** ATC run / status. */
    readonly atcRun: "application/vnd.sap.atc.run.v1+xml";
    /** Transport request tree (list). */
    readonly transportOrganizerTree: "application/vnd.sap.adt.transportorganizertree.v1+xml";
    /** Single transport request. */
    readonly transportOrganizer: "application/vnd.sap.adt.transportorganizer.v1+xml";
    /** Repository node structure. */
    readonly nodeStructure: "application/vnd.sap.adt.repository.nodestructure.v1+xml";
    /** Lock result envelope. */
    readonly lockResult: "application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result";
    /** Generic source (XML-wrapped). */
    readonly source: "application/vnd.sap.adt.source.v1+xml";
    /** Debugger variables request/response (ABAP XML). */
    readonly debuggerVariables: "application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.debugger.Variables";
    /** Debugger debuggee/step/listener documents (ABAP XML / dbg namespace). */
    readonly debugger: "application/vnd.sap.as+xml";
};
/** Build a query string from parameters (ADT style: repeated keys allowed). */
export declare function toQuery(params: AdtQueryParams | undefined): string;
export declare const ENDPOINTS: {
    /** Service discovery — CSRF probe endpoint; lists every ADT service. */
    readonly discovery: () => string;
    /** Quick object / source search. */
    readonly search: (query: AdtQueryParams) => string;
    /** Where-used references for an object (`?uri=` template). */
    readonly whereUsed: (query?: AdtQueryParams) => string;
    /** Data preview of a DDIC entity (table / structure / view). */
    readonly dataPreviewDdic: (name: string, query?: AdtQueryParams) => string;
    /** Data preview of a CDS view. */
    readonly dataPreviewCds: (name: string, query?: AdtQueryParams) => string;
    /** Freestyle SQL data preview. */
    readonly dataPreviewFreestyle: (query?: AdtQueryParams) => string;
    /** CDS associations of a data-preview entity (action=associationlist). */
    readonly dataPreviewCdsAssociations: (query?: AdtQueryParams) => string;
    /** Follow one CDS association (action=followassociation). */
    readonly dataPreviewCdsFollow: (query?: AdtQueryParams) => string;
    /** Repository node structure (package contents, tree browsing). */
    readonly nodeStructure: (query?: AdtQueryParams) => string;
    /** Activate a list of objects (POST + `method=activate`). */
    readonly activation: (query?: AdtQueryParams) => string;
    /**
     * Activation — compatibility path used by older / restricted backends
     * (e.g. abapGit-era "Compatibility" ADT profiles, NW 7.4x). The service is
     * registered under `/sap/bc/adt/activation` instead of
     * `/sap/bc/adt/repository/activation` there; the official Eclipse/VS Code
     * ADT client falls back to it automatically.
     */
    readonly activationCompatibility: (query?: AdtQueryParams) => string;
    /** Check run (syntax / ATC reporters). */
    readonly checkRuns: (query?: AdtQueryParams) => string;
    /** ABAP Unit run collection (start + poll). */
    readonly unitRuns: (query?: AdtQueryParams) => string;
    /** ABAP Unit results. */
    readonly unitResults: (query?: AdtQueryParams) => string;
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
    readonly unitTestRunsLegacy: (query?: AdtQueryParams) => string;
    /** ATC run collection (start + poll). */
    readonly atcRuns: (query?: AdtQueryParams) => string;
    /** ATC results. */
    readonly atcResults: (query?: AdtQueryParams) => string;
    /**
     * ATC worklist of one run — the finding form that carries quickfixInfo /
     * checksum attributes (the exemption markerId source; the checkstyle
     * results form does not carry them).
     */
    readonly atcWorklist: (runId: string, query?: AdtQueryParams) => string;
    /** ATC exemption application form (GET prefill / POST submit; `markerId` = finding quickfixInfo). */
    readonly atcExemptionsApply: (markerId: string, query?: AdtQueryParams) => string;
    /** ATC customizing (properties + exemption reasons). */
    readonly atcCustomizing: (query?: AdtQueryParams) => string;
    /** System users (Atom feed) — exemption approver candidates. */
    readonly systemUsers: (query?: AdtQueryParams) => string;
    /**
     * Quickfix evaluation: POST with the current source as body, `uri` query
     * points at the object source incl. `#start=line,column`.
     */
    readonly quickfixEvaluation: (query: AdtQueryParams) => string;
    /**
     * Repository type structure — the authoritative creatable-object-type
     * catalog (POST with an EMPTY body returns SEU_ADT_OBJECT_TYPE_DESCRIPTOR
     * rows incl. URI templates and per-type capabilities).
     */
    readonly typeStructure: (query?: AdtQueryParams) => string;
    /**
     * Per-type creation-validation endpoints (query params: objname /
     * description / objtype / packagename; FUGR children add fugrname).
     * "validate-only" is a separate endpoint per type — the create POST itself
     * has no dry-run parameter.
     */
    readonly validationByType: {
        readonly CLAS: (query?: AdtQueryParams) => string;
        readonly INTF: (query?: AdtQueryParams) => string;
        readonly PROG: (query?: AdtQueryParams) => string;
        readonly INCL: (query?: AdtQueryParams) => string;
        readonly FUNC: (query?: AdtQueryParams) => string;
        readonly FF: (query?: AdtQueryParams) => string;
        readonly TABL: (query?: AdtQueryParams) => string;
        readonly STRU: (query?: AdtQueryParams) => string;
        readonly DOMA: (query?: AdtQueryParams) => string;
        readonly DTEL: (query?: AdtQueryParams) => string;
        readonly TTYP: (query?: AdtQueryParams) => string;
        readonly VIEW: (query?: AdtQueryParams) => string;
        readonly ENQU: (query?: AdtQueryParams) => string;
        readonly SHLP: (query?: AdtQueryParams) => string;
        readonly TYPE: (query?: AdtQueryParams) => string;
        readonly DDLS: (query?: AdtQueryParams) => string;
        readonly DCLS: (query?: AdtQueryParams) => string;
        readonly DDLX: (query?: AdtQueryParams) => string;
        readonly BDEF: (query?: AdtQueryParams) => string;
        readonly SRVD: (query?: AdtQueryParams) => string;
        readonly MSAG: (query?: AdtQueryParams) => string;
        readonly DEVC: (query?: AdtQueryParams) => string;
    };
    /** CTO transport requests of the current user / system. */
    readonly transportRequests: (query?: AdtQueryParams) => string;
    /** Type-specific object creation endpoints (POST + `package` query param). */
    readonly createByType: {
        readonly CLAS: (query?: AdtQueryParams) => string;
        readonly INTF: (query?: AdtQueryParams) => string;
        readonly PROG: (query?: AdtQueryParams) => string;
        /**
         * Function groups. REAL-SYSTEM EVIDENCE (deloitte-kic S4C gateway,
         * 2026-09-14): the gateway serves the collection AND the object/source
         * URIs under `/functions/groups` — the `/fugr` spelling 404s there.
         * (Both spellings exist in the wild; the official ADT Eclipse client
         * posts here as well.)
         */
        readonly FUNC: (query?: AdtQueryParams) => string;
        /**
         * CDS data definitions. REAL-SYSTEM EVIDENCE (deloitte-kic + impc-dev,
         * 2026-09-14): the collection and the object/source URIs live under
         * `/ddic/ddl/sources` — the shorter `/ddls/sources` spelling 404s on
         * these gateways. CT `application/vnd.sap.adt.ddlSource+xml` (NO v2 on
         * the real wire), body root `<ddl:ddlSource>`.
         */
        readonly DDLS: (query?: AdtQueryParams) => string;
        readonly TABL: (query?: AdtQueryParams) => string;
        readonly STRU: (query?: AdtQueryParams) => string;
        readonly DOMA: (query?: AdtQueryParams) => string;
        readonly DTEL: (query?: AdtQueryParams) => string;
        /**
         * Table types. REAL-SYSTEM EVIDENCE (both systems, 2026-09-14): the
         * CREATE media type is the SINGULAR `tabletype.v1+xml` (the collection
         * spelling `tabletypes.v2+xml` is the v2 metadata face).
         */
        readonly TTYP: (query?: AdtQueryParams) => string;
        readonly MSAG: (query?: AdtQueryParams) => string;
        readonly DEVC: (query?: AdtQueryParams) => string;
        /** CDS access control. CT dclSource.v1, body `<dcl:dclSource>`. */
        readonly DCLS: (query?: AdtQueryParams) => string;
        /** CDS metadata extension. CT ddic.ddlx.v1, body `<ddlxsources:ddlxSource>`. */
        readonly DDLX: (query?: AdtQueryParams) => string;
        /**
         * RAP behavior definition. REAL-SYSTEM EVIDENCE (deloitte-kic): the
         * collection lives at `/bo/behaviordefinitions` (NOT `/bdef/sources`),
         * CT blues.v1, body `<blue:blueSource>`; object URIs follow the same
         * prefix.
         */
        readonly BDEF: (query?: AdtQueryParams) => string;
        /**
         * Service definition. CT ddic.srvd.v1; the source type rides as a BODY
         * attribute (`srvd:srvdSourceType="S"`), not a query param (the query
         * form 400s).
         */
        readonly SRVD: (query?: AdtQueryParams) => string;
    };
    /** Modern deletion service (POST + `del:deletionRequest` body). */
    readonly deletion: (query?: AdtQueryParams) => string;
    /** Runtime dumps feed (ST22 short-dump list; Atom feed, $-style paging). */
    readonly runtimeDumps: (query?: AdtQueryParams) => string;
    /** One runtime dump by id; `view` selects default/summary/formatted. */
    readonly runtimeDump: (dumpId: string, view?: "default" | "summary" | "formatted") => string;
    /**
     * Gateway error log feed (Atom, `/sap/bc/adt/gw/errorlog`). Same $-style
     * filter/paging dialect as the runtime dumps; the user filter attribute is
     * `username` (NOT `user` as in the dumps feed).
     */
    readonly gatewayErrorLog: (query?: AdtQueryParams) => string;
    /** One gateway error log entry (`errorlog:errorEntry` XML detail). */
    readonly gatewayErrorLogEntry: (errorType: string, errorId: string) => string;
    /** Execute an ABAP executable program (console output as text/plain). */
    readonly programRun: (programName: string) => string;
    /** Execute an `if_oo_adt_classrun` class (console output as text/plain). */
    readonly classRun: (className: string) => string;
    /** Protocol-level `$batch` (multipart/mixed embedded HTTP requests). */
    readonly batch: () => string;
    /** Debugger core resource (steps / variable access via `?method=`). */
    readonly debugger: (query?: AdtQueryParams) => string;
    /** Debugger listener registration (POST listen / GET status / DELETE detach). */
    readonly debuggerListeners: (query?: AdtQueryParams) => string;
    /** Debugger breakpoint collection (external scope). */
    readonly debuggerBreakpoints: (query?: AdtQueryParams) => string;
    /** One debugger breakpoint by id. */
    readonly debuggerBreakpoint: (id: string, query?: AdtQueryParams) => string;
    /** Debugger call stack (absent on older backends, e.g. 7.50 → 404). */
    readonly debuggerStack: (query?: AdtQueryParams) => string;
    /**
     * Textelements subsources of a program (plain-text custom format):
     * `symbols` (text symbols I), `selections` (selection texts S),
     * `headings` (list headings H).
     */
    readonly textElements: (programName: string, subsource: "symbols" | "selections" | "headings") => string;
    /** Saved-but-inactive object list (B8). */
    readonly inactiveObjects: (query?: AdtQueryParams) => string;
    /** ABAP pretty printer (I7; POST source as text/plain, text/plain answer). */
    readonly prettyPrinter: (query?: AdtQueryParams) => string;
    /** Element information at a source position / by full name (D6; POST). */
    readonly elementInfo: (query?: AdtQueryParams) => string;
    /** ATC check variant list (I1; nameditem XML). */
    readonly atcVariants: (query?: AdtQueryParams) => string;
    /**
     * Language documentation (C9): abap/dcl/ddl/ddla/ddlx/dras `langu`
     * collections. The abap family answers GET with `query=`; the others are
     * POST-only on 7.5x backends.
     */
    readonly keywordDoc: (family: string, query?: AdtQueryParams) => string;
    /** Service binding types (F12; nameditem XML, `name`/`description`/`data` children). */
    readonly bindingTypes: (query?: AdtQueryParams) => string;
    /** One service binding document (F13 read; `servicebinding.v2+xml`). */
    readonly serviceBinding: (name: string, query?: AdtQueryParams) => string;
    /** BDEF validation (F9; POST saved source, query objname/description/packagename). */
    readonly bdefValidation: (query?: AdtQueryParams) => string;
    /**
     * Repository object generators feed (RAP / business-configuration wizards;
     * Atom feed, entries carry `…/repository/generator/{content,schema,uiconfig}`
     * links). Real-system evidence (deloitte-kic, 2026-12-30): 3 entries —
     * smbc, uiservice, webapiservice; requires `Accept: application/atom+xml;type=feed`.
     */
    readonly repositoryGenerators: (query?: AdtQueryParams) => string;
    /**
     * BDEF implementation-type values (F9/F10 helper): named-item list
     * (`{?name}` = the CDS entity the behavior definition would be created for).
     * Template from the kic discovery document:
     * `/sap/bc/adt/bo/behaviordefinitions/implementationtypevalues{?name}`.
     */
    readonly bdefImplementationTypes: (query?: AdtQueryParams) => string;
    /**
     * ADT compatibility/feature graph (2026-12-30 endpoint inventory N1):
     * `<compatibility:graph>` with `<nodes><node nameSpace name/></nodes>` and
     * `<edges><edge isObligatory><sourceNode/><targetNode/></edge></edges>`.
     * Real-system evidence (deloitte-kic): 207 nodes / 105 edges, 32 KB.
     */
    readonly compatibilityGraph: (query?: AdtQueryParams) => string;
    /**
     * Supported classification types (C12 helper): named-item list of the
     * object-type names the backend's classification API accepts. Real-system
     * evidence (deloitte-kic): 200, 18 items (BADI_DEF, CDS_STOB, CLAS, DOMA,
     * DTEL, FUNC, INTF, MSAG, SHLP, TABL, TTYP, TYPE, …).
     */
    readonly classificationSupportedTypes: (query?: AdtQueryParams) => string;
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
    readonly ddlElementInfo: (query?: AdtQueryParams) => string;
};
//# sourceMappingURL=endpoints.d.ts.map