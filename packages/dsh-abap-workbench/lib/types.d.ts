/**
 * Wire vocabulary shared by the Workbench host half and the `abap-adt` preset
 * adapter. Everything here is plain JSON-safe data; no ADT protocol type leaks
 * into the browser page.
 */
/** One configured ABAP destination, safe to show in the browser. */
export interface WorkbenchDestination {
    name: string;
    description?: string;
    /** `true` when the destination is backed by the in-process ADT mock. */
    mock?: boolean;
    /** dev / qa / prd environment tier, when declared. */
    profile?: string;
    /** http | bridge. */
    transport?: string;
    /** Workspace configuration file that contributed this destination. */
    workspaceFile?: string;
}
/** Read one system object (current saved/inactive source by default). */
export interface WorkbenchReadRequest {
    destination?: string;
    objectUri?: string;
    type?: string;
    name?: string;
    version?: 'active' | 'inactive' | 'saved' | 'latest';
    cwd?: string;
    signal?: AbortSignal;
}
export interface WorkbenchReadResult {
    /** Destination that actually served the read. */
    destination: string;
    uri: string;
    type: string;
    name: string;
    description?: string;
    source: string;
    totalLines: number;
    version?: string;
}
export interface WorkbenchSearchRequest {
    destination?: string;
    query: string;
    maxResults?: number;
    cwd?: string;
    signal?: AbortSignal;
}
export interface WorkbenchSearchHit {
    name: string;
    type: string;
    label?: string;
    uri: string;
    description?: string;
    packageName?: string;
}
export interface WorkbenchSearchResult {
    objects: WorkbenchSearchHit[];
    note?: string;
}
export interface WorkbenchPackageRequest {
    destination?: string;
    packageName: string;
    /** Optional ADT object type filter, e.g. CLAS/OC — lets a large package load one type at a time. */
    objectType?: string;
    cwd?: string;
    signal?: AbortSignal;
}
export interface WorkbenchPackageResult {
    objects: Array<{
        name: string;
        type: string;
        uri: string;
        category?: string;
    }>;
    note?: string;
    /** True when the backend returned as many objects as the requested limit. */
    truncated?: boolean;
    /** The limit that was requested (for the UI's cap hint). */
    limit?: number;
}
/** Root-level package discovery for the explorer tree. */
export interface WorkbenchPackagesRequest {
    destination?: string;
    /** Optional name filter; omitted lists the packages the backend search can see. */
    query?: string;
    cwd?: string;
    signal?: AbortSignal;
}
export interface WorkbenchPackageSummary {
    name: string;
    description?: string;
}
export interface WorkbenchPackagesResult {
    packages: WorkbenchPackageSummary[];
    note?: string;
}
/** Compare the saved (current) source with the last activated version. */
export interface WorkbenchDiffRequest {
    destination?: string;
    objectUri?: string;
    type?: string;
    name?: string;
    cwd?: string;
    signal?: AbortSignal;
}
export interface WorkbenchDiffResult {
    before: string;
    after: string;
    unified: string;
    added: number;
    removed: number;
    labels?: {
        before?: string;
        after?: string;
    };
    note?: string;
}
/** Version-feed row (read-only history affordance). */
export interface WorkbenchVersion {
    versionId: string;
    author?: string;
    updatedAt?: string;
    title?: string;
    transportRequest?: string;
    contentUri?: string;
}
/**
 * The live ADT stack of one `abap-adt` plugin instance. The preset plugin
 * attaches it at mount; the Workbench only routes requests into it, so system
 * access always goes through the destination registry, policy, OCC snapshots
 * and credentials of the session that owns the toolset.
 */
export interface WorkbenchProvider {
    id: string;
    destinations(cwd?: string): Promise<WorkbenchDestination[]>;
    read(request: WorkbenchReadRequest): Promise<WorkbenchReadResult>;
    search(request: WorkbenchSearchRequest): Promise<WorkbenchSearchResult>;
    packageContent(request: WorkbenchPackageRequest): Promise<WorkbenchPackageResult>;
    /** Root-level package list for the explorer tree (best-effort; may be empty). */
    listPackages?(request: WorkbenchPackagesRequest): Promise<WorkbenchPackagesResult>;
    versions?(request: WorkbenchDiffRequest): Promise<WorkbenchVersion[]>;
    diffVersions?(request: WorkbenchDiffRequest): Promise<WorkbenchDiffResult>;
}
export interface WorkbenchReadInput {
    sessionId: string;
    destination: string;
    type: string;
    name: string;
    uri?: string;
    description?: string;
    /** Full source only — windowed/method reads must omit it. */
    source?: string;
    totalLines?: number;
    at?: string;
}
export type WorkbenchChangeStatus = 'modified' | 'created' | 'deleted';
export interface WorkbenchChangeInput {
    sessionId: string;
    destination: string;
    type: string;
    name: string;
    uri?: string;
    /** adt_* tool that produced the change. */
    tool: string;
    status: WorkbenchChangeStatus;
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
/** Summary row the browser lists; full text is fetched per change. */
export interface WorkbenchChangeSummary {
    id: string;
    destination: string;
    type: string;
    name: string;
    uri?: string;
    tool: string;
    status: WorkbenchChangeStatus;
    added: number;
    removed: number;
    at: string;
    transport?: string;
    persisted?: boolean;
    activated?: boolean;
    note?: string;
}
export interface WorkbenchReadSummary {
    id: string;
    destination: string;
    type: string;
    name: string;
    uri?: string;
    description?: string;
    totalLines?: number;
    at: string;
}
/** The service the `abap-adt` preset plugin looks up via `ctx.get`. */
export interface WorkbenchSink {
    attach(provider: WorkbenchProvider): () => void;
    recordRead(input: WorkbenchReadInput): void;
    baseline(query: {
        destination: string;
        type: string;
        name: string;
    }): string | undefined;
    recordChange(input: WorkbenchChangeInput): void;
}
//# sourceMappingURL=types.d.ts.map