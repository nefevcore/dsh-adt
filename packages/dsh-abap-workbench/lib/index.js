/**
 * @nefevcore/abap-adt-workbench — host half.
 *
 * Profile-level service (`abapWorkbench`) backing the browser ABAP Workbench:
 *
 *  - a session-scoped store of system reads and adt_* edit diffs (the page is
 *    a virtual workspace: one file per SAP object, one diff per edit);
 *  - an authenticated JSON route on the Connection `/api` channel
 *    (`POST /api/abap-workbench`), so the browser never talks to SAP directly
 *    and the existing browser session/auth fence stays in charge;
 *  - a provider seam the `abap-adt` preset plugin attaches at mount. The
 *    Workbench deliberately owns NO ADT protocol logic: reads, searches and
 *    version comparisons execute in the session's live registry, under its
 *    destination table, permission policy and credential resolver.
 *
 * The page client lives in `./client.js` (a `window.__ModuleLoader__` factory).
 */
import { randomUUID } from 'node:crypto';
export const name = 'abap-workbench';
/** Exact Fetch route on the authenticated Connection channel. */
const API_PATH = '/api/abap-workbench';
/** Complete sources kept for a change: larger objects are still diffed but clipped. */
const MAX_SOURCE_CHARS = 512 * 1024;
/** Unified diff text kept per change. */
const MAX_DIFF_CHARS = 256 * 1024;
const MAX_CHANGES_PER_SESSION = 200;
const MAX_READS_PER_SESSION = 60;
function typeKey(type) {
    return (type.split('/')[0] ?? '?').toUpperCase() || '?';
}
function objectKey(destination, type, name) {
    return `${destination}\u0000${typeKey(type)}\u0000${name.toUpperCase()}`;
}
function clip(text, max) {
    if (text.length <= max)
        return { text, truncated: false };
    // Keep the head: the beginning of an ABAP object is the most useful part of
    // a pathological 5 MB include, and the client shows an explicit truncation note.
    return { text: `${text.slice(0, max)}\n… (truncated by the ABAP Workbench)`, truncated: true };
}
function isoNow() {
    return new Date().toISOString();
}
function messageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
function jsonResponse(value, status = 200) {
    return new Response(JSON.stringify(value), {
        status,
        headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
        },
    });
}
/**
 * The Workbench service. One instance per Host process; every `abap-adt`
 * plugin instance attaches one provider, and every session owns its own read
 * history / change ledger here.
 */
export class WorkbenchService {
    ctx;
    providers = new Map();
    changes = new Map();
    reads = new Map();
    baselines = new Map();
    constructor(ctx) {
        this.ctx = ctx;
    }
    // ------------------------------------------------------------------ sink
    attach(provider) {
        this.providers.set(provider.id, provider);
        return () => {
            this.providers.delete(provider.id);
        };
    }
    recordRead(input) {
        const at = input.at ?? isoNow();
        const records = this.reads.get(input.sessionId) ?? [];
        const key = objectKey(input.destination, input.type, input.name);
        const summary = {
            id: `read:${key}`,
            destination: input.destination,
            type: input.type,
            name: input.name,
            ...(input.uri ? { uri: input.uri } : {}),
            ...(input.description ? { description: input.description } : {}),
            ...(input.totalLines !== undefined ? { totalLines: input.totalLines } : {}),
            at,
        };
        const next = [summary, ...records.filter((record) => record.id !== summary.id)];
        this.reads.set(input.sessionId, next.slice(0, MAX_READS_PER_SESSION));
        // Only a full source is a valid diff base; windowed/method reads refresh the
        // recent-files list but never overwrite the baseline with a partial file.
        if (input.source !== undefined && input.source.length <= MAX_SOURCE_CHARS) {
            this.baselines.set(key, {
                destination: input.destination,
                type: input.type,
                name: input.name,
                ...(input.uri ? { uri: input.uri } : {}),
                source: input.source,
                at,
            });
        }
    }
    baseline(query) {
        return this.baselines.get(objectKey(query.destination, query.type, query.name))?.source;
    }
    recordChange(input) {
        const before = clip(input.before, MAX_SOURCE_CHARS);
        const after = clip(input.after, MAX_SOURCE_CHARS);
        const unified = clip(input.unified, MAX_DIFF_CHARS);
        const note = input.note ??
            ([before.truncated ? 'before source clipped' : '', after.truncated ? 'after source clipped' : '', unified.truncated ? 'diff clipped' : '']
                .filter(Boolean)
                .join('; ') || undefined);
        const record = {
            ...input,
            before: before.text,
            after: after.text,
            unified: unified.text,
            ...(note ? { note } : {}),
            id: randomUUID(),
            at: isoNow(),
        };
        const list = this.changes.get(input.sessionId) ?? [];
        const next = [record, ...list];
        this.changes.set(input.sessionId, next.slice(0, MAX_CHANGES_PER_SESSION));
        const key = objectKey(input.destination, input.type, input.name);
        if (input.status === 'deleted' || input.after.length === 0)
            this.baselines.delete(key);
        else if (!after.truncated) {
            // A clipped source must never become the base of the NEXT diff: the
            // baseline has to be the complete server text or nothing at all.
            this.baselines.set(key, {
                destination: input.destination,
                type: input.type,
                name: input.name,
                ...(input.uri ? { uri: input.uri } : {}),
                source: input.after,
                at: record.at,
            });
        }
    }
    // -------------------------------------------------------------- discovery
    cwdOf(sessionId) {
        if (!sessionId)
            return undefined;
        const agents = this.ctx.get('agents');
        try {
            return agents?.get(sessionId)?.session?.header?.cwd;
        }
        catch {
            return undefined;
        }
    }
    async listDestinations(cwd) {
        const merged = new Map();
        for (const provider of this.providers.values()) {
            try {
                for (const destination of await provider.destinations(cwd))
                    merged.set(destination.name, destination);
            }
            catch {
                // One broken provider must not hide the destinations of the others.
            }
        }
        return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
    }
    /**
     * Try providers in most-recently-attached order. A destination the newest
     * provider does not know is the one case worth retrying on the next provider;
     * a genuine SAP/policy failure surfaces immediately (never quietly against a
     * different system).
     */
    async call(destination, run) {
        const providers = [...this.providers.values()].reverse();
        if (providers.length === 0) {
            throw new Error('ABAP Workbench: no ABAP session is attached — open a session created with the ABAP Development preset.');
        }
        let lastError;
        for (const provider of providers) {
            try {
                return await run(provider);
            }
            catch (error) {
                lastError = error;
                if (!/Unknown ADT destination|No ADT destination/i.test(messageOf(error)))
                    throw error;
            }
        }
        throw lastError instanceof Error ? lastError : new Error(messageOf(lastError));
    }
    // ------------------------------------------------------------------ reads
    summaries(sessionId) {
        if (!sessionId)
            return [];
        return (this.changes.get(sessionId) ?? []).map((change) => ({
            id: change.id,
            destination: change.destination,
            type: change.type,
            name: change.name,
            ...(change.uri ? { uri: change.uri } : {}),
            tool: change.tool,
            status: change.status,
            added: change.added,
            removed: change.removed,
            at: change.at,
            ...(change.transport ? { transport: change.transport } : {}),
            ...(change.persisted !== undefined ? { persisted: change.persisted } : {}),
            ...(change.activated !== undefined ? { activated: change.activated } : {}),
            ...(change.note ? { note: change.note } : {}),
        }));
    }
    readSummaries(sessionId) {
        if (!sessionId)
            return [];
        return (this.reads.get(sessionId) ?? []).map((record) => ({
            id: record.id,
            destination: record.destination,
            type: record.type,
            name: record.name,
            ...(record.uri ? { uri: record.uri } : {}),
            ...(record.description ? { description: record.description } : {}),
            ...(record.totalLines !== undefined ? { totalLines: record.totalLines } : {}),
            at: record.at,
        }));
    }
    async bootstrap(sessionId) {
        const cwd = this.cwdOf(sessionId);
        return {
            available: this.providers.size > 0,
            destinations: await this.listDestinations(cwd),
            changes: this.summaries(sessionId),
            reads: this.readSummaries(sessionId),
            ...(sessionId ? { sessionId } : {}),
            generatedAt: isoNow(),
        };
    }
    // --------------------------------------------------------------- dispatch
    async handle(payload, signal) {
        const action = typeof payload.action === 'string' ? payload.action : '';
        const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : undefined;
        const cwd = this.cwdOf(sessionId);
        const destination = typeof payload.destination === 'string' ? payload.destination : undefined;
        switch (action) {
            case 'bootstrap':
                return this.bootstrap(sessionId);
            case 'changes':
                return { changes: this.summaries(sessionId) };
            case 'change': {
                if (!sessionId)
                    throw new Error('change: sessionId is required');
                if (typeof payload.id !== 'string')
                    throw new Error('change: id is required');
                const found = (this.changes.get(sessionId) ?? []).find((change) => change.id === payload.id);
                if (!found)
                    throw new Error(`change: ${payload.id} is not in this session's change ledger`);
                return { change: found };
            }
            case 'read': {
                const request = {
                    ...(destination ? { destination } : {}),
                    ...(typeof payload.objectUri === 'string' ? { objectUri: payload.objectUri } : {}),
                    ...(typeof payload.type === 'string' ? { type: payload.type } : {}),
                    ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
                    ...(typeof payload.version === 'string' ? { version: payload.version } : {}),
                    ...(cwd ? { cwd } : {}),
                    ...(signal ? { signal } : {}),
                };
                const result = await this.call(destination, (provider) => provider.read(request));
                if (sessionId) {
                    this.recordRead({
                        sessionId,
                        destination: result.destination,
                        type: result.type,
                        name: result.name,
                        ...(result.uri ? { uri: result.uri } : {}),
                        ...(result.description ? { description: result.description } : {}),
                        source: result.source,
                        totalLines: result.totalLines,
                    });
                }
                return result;
            }
            case 'search': {
                if (typeof payload.query !== 'string' || payload.query.trim().length === 0)
                    throw new Error('search: query is required');
                const request = {
                    ...(destination ? { destination } : {}),
                    query: payload.query,
                    ...(typeof payload.maxResults === 'number' ? { maxResults: payload.maxResults } : {}),
                    ...(cwd ? { cwd } : {}),
                    ...(signal ? { signal } : {}),
                };
                return this.call(destination, (provider) => provider.search(request));
            }
            case 'package': {
                if (typeof payload.packageName !== 'string' || payload.packageName.trim().length === 0) {
                    throw new Error('package: packageName is required');
                }
                const request = {
                    ...(destination ? { destination } : {}),
                    packageName: payload.packageName.trim(),
                    ...(typeof payload.objectType === 'string' && payload.objectType.length > 0 ? { objectType: payload.objectType } : {}),
                    ...(cwd ? { cwd } : {}),
                    ...(signal ? { signal } : {}),
                };
                return this.call(destination, (provider) => provider.packageContent(request));
            }
            case 'packages': {
                const request = {
                    ...(destination ? { destination } : {}),
                    ...(typeof payload.query === 'string' && payload.query.trim().length > 0 ? { query: payload.query.trim() } : {}),
                    ...(cwd ? { cwd } : {}),
                    ...(signal ? { signal } : {}),
                };
                return this.call(destination, async (provider) => {
                    if (!provider.listPackages)
                        return { packages: [], note: 'this ABAP provider does not expose package discovery' };
                    return provider.listPackages(request);
                });
            }
            case 'versions': {
                const request = {
                    ...(destination ? { destination } : {}),
                    ...(typeof payload.objectUri === 'string' ? { objectUri: payload.objectUri } : {}),
                    ...(typeof payload.type === 'string' ? { type: payload.type } : {}),
                    ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
                    ...(cwd ? { cwd } : {}),
                    ...(signal ? { signal } : {}),
                };
                return this.call(destination, async (provider) => {
                    if (!provider.versions)
                        throw new Error('versions: this ABAP provider does not expose version history');
                    return { versions: await provider.versions(request) };
                });
            }
            case 'diffActive': {
                const request = {
                    ...(destination ? { destination } : {}),
                    ...(typeof payload.objectUri === 'string' ? { objectUri: payload.objectUri } : {}),
                    ...(typeof payload.type === 'string' ? { type: payload.type } : {}),
                    ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
                    ...(cwd ? { cwd } : {}),
                    ...(signal ? { signal } : {}),
                };
                return this.call(destination, async (provider) => {
                    if (!provider.diffVersions)
                        throw new Error('diffActive: this ABAP provider does not expose version comparison');
                    return provider.diffVersions(request);
                });
            }
            default:
                throw new Error(`unknown action ${JSON.stringify(action)}`);
        }
    }
}
/** Build the exact Fetch route registered on the authenticated Connection channel. */
export function createRoute(service) {
    return {
        path: API_PATH,
        methods: ['POST'],
        requestBody: 'buffered',
        async fetch(request) {
            try {
                const payload = (await request.json());
                if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
                    return jsonResponse({ ok: false, error: 'request body must be a JSON object' }, 400);
                }
                const data = await service.handle(payload, request.signal);
                return jsonResponse({ ok: true, data });
            }
            catch (error) {
                return jsonResponse({ ok: false, error: messageOf(error) });
            }
        },
    };
}
/**
 * Host plugin entry: provide the service the preset adapter attaches to, and
 * mount the browser route once the Connection service is live.
 */
export function apply(ctx) {
    const service = new WorkbenchService(ctx);
    const disposers = [];
    disposers.push(ctx.provide('abapWorkbench', service));
    ctx.inject(['connection'], (child) => {
        const connection = child.get('connection');
        if (!connection?.fetch) {
            // A non-Web composition (headless/SDK) has no browser carrier; the
            // service still exists so ABAP sessions can record without failing.
            return;
        }
        child.effect(() => connection.fetch.register(createRoute(service)), 'abap-workbench: /api route');
    });
    return () => {
        for (const dispose of disposers.reverse()) {
            try {
                dispose();
            }
            catch {
                // Best-effort teardown: the loader owns diagnostics.
            }
        }
    };
}
//# sourceMappingURL=index.js.map