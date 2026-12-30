import type { Context } from '@deepseek-ai/cordis';
import type { WorkbenchChangeInput, WorkbenchChangeSummary, WorkbenchDestination, WorkbenchProvider, WorkbenchReadInput, WorkbenchReadSummary, WorkbenchSink } from './types.js';
export type * from './types.js';
export declare const name = "abap-workbench";
/** Route shape the Connection service accepts for an exact Fetch path. */
interface ConnectionFetchRoute {
    path: string;
    methods: string[];
    requestBody?: 'buffered' | 'stream';
    fetch(request: Request): Promise<Response> | Response;
}
/**
 * The Workbench service. One instance per Host process; every `abap-adt`
 * plugin instance attaches one provider, and every session owns its own read
 * history / change ledger here.
 */
export declare class WorkbenchService implements WorkbenchSink {
    private readonly ctx;
    private readonly providers;
    private readonly changes;
    private readonly reads;
    private readonly baselines;
    constructor(ctx: Context);
    attach(provider: WorkbenchProvider): () => void;
    recordRead(input: WorkbenchReadInput): void;
    baseline(query: {
        destination: string;
        type: string;
        name: string;
    }): string | undefined;
    recordChange(input: WorkbenchChangeInput): void;
    private cwdOf;
    private listDestinations;
    /**
     * Try providers in most-recently-attached order. A destination the newest
     * provider does not know is the one case worth retrying on the next provider;
     * a genuine SAP/policy failure surfaces immediately (never quietly against a
     * different system).
     */
    private call;
    private summaries;
    private readSummaries;
    bootstrap(sessionId: string | undefined): Promise<{
        available: boolean;
        destinations: WorkbenchDestination[];
        changes: WorkbenchChangeSummary[];
        reads: WorkbenchReadSummary[];
        sessionId?: string;
        generatedAt: string;
    }>;
    handle(payload: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
}
/** Build the exact Fetch route registered on the authenticated Connection channel. */
export declare function createRoute(service: WorkbenchService): ConnectionFetchRoute;
/**
 * Host plugin entry: provide the service the preset adapter attaches to, and
 * mount the browser route once the Connection service is live.
 */
export declare function apply(ctx: Context): () => void;
//# sourceMappingURL=index.d.ts.map