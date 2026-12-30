/**
 * adt_log_read — the unified read-only log / error entry point
 * (docs/log-error-consolidation.md, Phase A):
 *
 *   - source:'dump'    — ABAP runtime dumps (short dumps, ST22): the filtered
 *                        feed, or one dump in three views (structured sections,
 *                        HTML summary, plain-text formatted analysis).
 *   - source:'gateway' — the SAP Gateway error log (OData / ICF request
 *                        failures; /sap/bc/adt/gw/errorlog): the feed, or one
 *                        error in full (service info, exceptions, source
 *                        excerpt, call stack).
 *
 * It merges the former `adt_dumps` and `adt_gateway_errors` into ONE tool with
 * ONE return shape ({source, mode, count, note?, entries[], detail?}) so an
 * agent reads every log source the same way. The former names no longer
 * register (REMOVED_LOG_GROUP_TOOLS / CONSOLIDATION_MIGRATION).
 *
 *   - source:'trace'   — ABAP profiler traces (ST12 / ABAP Profiler): the Atom
 *                        feed of trace files, or one trace's analysis
 *                        (hitlist / statements / dbAccesses) via id.
 *   - source:'sqlm'    — SQL Monitor (SQLM): the /sap/bc/adt/sqlm/data marker
 *                        XML (aggregated / nonAggregated snapshot data); an
 *                        empty snapshot set is a truthful empty list + note.
 *
 * Read-only, zero policy gate: it never writes SAP state. The old invariants
 * survive unchanged: dump detail raw cap (8,000 chars) + metadata-only →
 * formatted fallback; full-page detection via top+1; honest "showing N, and
 * there may be more" note; gateway needs BOTH type and transactionId.
 *
 * Still out of scope: application log (SLG1), system log (SM21), local file
 * output (targetFile — P2).
 */
import { defineTool } from '../tooldef.js';
import { sessionCwd, DESTINATION_PARAM, clampWithNote, destinationOf, isAdtServiceUnavailable, optStr, showingUnknownTotal, text, } from './common.js';
/** `YYYYMMDD` / `YYYYMMDDHHMMSS` sanity for the time-range filters. */
function normalizeStamp(value, label) {
    const trimmed = value.trim();
    if (!/^\d{8}(\d{6})?$/.test(trimmed)) {
        throw new Error(`adt_log_read: ${label} must be YYYYMMDD or YYYYMMDDHHMMSS, got '${value}'`);
    }
    return trimmed;
}
/** Drop undefined-valued keys so optional fields are omitted, not null. */
function definedOnly(obj) {
    const out = {};
    for (const [k, v] of Object.entries(obj))
        if (v !== undefined)
            out[k] = v;
    return out;
}
const LOG_ENTRY_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        id: { type: 'string', required: true },
        source: { type: 'string', required: true },
        severity: { type: 'string' },
        timestamp: { type: 'string' },
        user: { type: 'string' },
        object: { type: 'string' },
        code: { type: 'string' },
        message: { type: 'string', required: true },
        extra: { type: 'object', additionalProperties: true },
    },
};
export function logReadTools(deps) {
    const { registry } = deps;
    return [
        defineTool({
            name: 'adt_log_read',
            access: 'read',
            description: 'Unified READ-ONLY log / error / trace reader. `source:"dump"` = ABAP runtime dumps (short dumps, ST22): ' +
                'WITHOUT `id` the filtered feed (user, from/to, top/skip); WITH `id` (the feed dump id) one dump in `view` ' +
                'default (structured sections: error type, program, user, error analysis) / summary (HTML overview) / ' +
                'formatted (plain-text analysis). `source:"gateway"` = SAP Gateway error log (OData / ICF request failures): ' +
                'WITHOUT `id` the filtered feed; WITH `id` (or BOTH `type` and `transactionId`) one error in full — failing ' +
                'service info, raised exceptions, source excerpt around the error line, ABAP call stack. ' +
                '`source:"trace"` = ABAP profiler traces (ST12 / ABAP Profiler): WITHOUT `id` the trace-file feed (user, ' +
                'top/skip); WITH `id` (a trace id from the feed) the trace analysis in `view` hitlist (default) / statements ' +
                '/ dbAccesses. `source:"sqlm"` = SQL Monitor (SQLM) snapshot/marker data (aggregated + non-aggregated); an ' +
                'empty SQLM snapshot set is an empty list with a note (not a failure). ' +
                'Returns one unified shape {source, mode, count, note?, entries[], detail?}. ' +
                'Application log (SLG1) and system log (SM21) are NOT sources yet. Read-only; use after a run fails to pull ' +
                'the actual error or profile.',
            parameters: {
                source: {
                    type: 'string',
                    required: true,
                    enum: ['dump', 'gateway', 'trace', 'sqlm'],
                    description: "Log source (required): 'dump' = ST22 short dumps; 'gateway' = SAP Gateway error log (OData/ICF); " +
                        "'trace' = ABAP profiler traces (ST12); 'sqlm' = SQL Monitor snapshot/marker data.",
                },
                id: {
                    type: 'string',
                    description: "Detail mode key: dump = the dump id from the feed; gateway = '<type>/<transactionId>'; trace = the trace id " +
                        '(or trace URI) from the feed. Omit for the list. source \'sqlm\' has no detail form.',
                },
                view: {
                    type: 'string',
                    enum: ['default', 'summary', 'formatted', 'hitlist', 'statements', 'dbAccesses'],
                    description: "dump detail: default (structured sections) / summary / formatted. trace detail: hitlist (default) / " +
                        'statements / dbAccesses.',
                },
                dumpId: {
                    type: 'string',
                    description: 'Migration alias for `source:"dump"` + `id` (used only when `id` is omitted).',
                },
                type: {
                    type: 'string',
                    description: 'Migration alias for gateway detail (requires `transactionId` too; used only when `id` is omitted).',
                },
                transactionId: {
                    type: 'string',
                    description: 'Migration alias for gateway detail (requires `type` too; used only when `id` is omitted).',
                },
                user: { type: 'string', description: 'List: only log entries of this user (default: all users).' },
                from: { type: 'string', description: 'List: time-range start, YYYYMMDD or YYYYMMDDHHMMSS (server-side).' },
                to: { type: 'string', description: 'List: time-range end, YYYYMMDD or YYYYMMDDHHMMSS (server-side).' },
                top: { type: 'integer', description: 'List: max entries to return (default 20, clamped to 1–100).' },
                skip: { type: 'integer', description: 'List: skip the first N feed entries (server-side paging).' },
                severity: {
                    type: 'string',
                    enum: ['error', 'warning', 'info', 'all'],
                    description: 'Optional severity filter. v1 sources (dump / gateway) only contain error entries; another value returns ' +
                        'the entries with a note saying this source only has error severity.',
                },
                object: {
                    type: 'string',
                    description: 'Optional object filter (best-effort, CLIENT-side message/title match — neither v1 feed has a server-side ' +
                        'object filter; a note says so).',
                },
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        source: { type: 'string', required: true },
                        mode: { type: 'string', required: true },
                        count: { type: 'integer', required: true },
                        note: { type: 'string' },
                        entries: { type: 'array', items: LOG_ENTRY_SCHEMA },
                        detail: { type: 'object', additionalProperties: true },
                    },
                },
                render: (_args, value) => {
                    if (value.mode === 'list') {
                        const lines = [`Log entries (${value.source}, ${value.count}):`];
                        for (const e of value.entries ?? []) {
                            // Dump ids CONTAIN SPACES — quote the id so its boundaries are
                            // obvious and the whole key survives copy/paste into a detail call.
                            lines.push(`- ${e.severity ? `[${e.severity}] ` : ''}${e.message} — id="${e.id}"` +
                                `${e.timestamp ? ` @ ${e.timestamp}` : ''}${e.user ? ` by ${e.user}` : ''}` +
                                `${e.code ? ` [${e.code}]` : ''}`);
                            const extra = e.extra ?? {};
                            if (typeof extra.package === 'string' && extra.package)
                                lines.push(`    package: ${extra.package}`);
                        }
                        if ((value.entries ?? []).length === 0) {
                            lines.push(`(no ${value.source} entries found)`);
                        }
                        if (value.note)
                            lines.push(`Note: ${value.note}`);
                        return text(lines.join('\n'));
                    }
                    const d = (value.detail ?? {});
                    if (value.source === 'dump') {
                        const lines = [
                            `Dump ${d.id}${d.message ? ` — ${d.message}` : ''}${d.view ? ` (view: ${d.view})` : ''}`,
                        ];
                        if (d.note)
                            lines.push(`Note: ${d.note}`);
                        if (d.raw !== undefined) {
                            lines.push('', String(d.raw));
                            if (d.rawTruncated)
                                lines.push('… (raw view truncated)');
                        }
                        else {
                            for (const s of (d.sections ?? [])) {
                                lines.push(`${s.name}: ${s.value}`);
                            }
                        }
                        return text(lines.join('\n'));
                    }
                    if (value.source === 'trace') {
                        const lines = [`ABAP trace ${d.id}${d.view ? ` (${d.view})` : ''}`];
                        if (d.note)
                            lines.push(`Note: ${d.note}`);
                        for (const t of (d.entries ?? [])) {
                            lines.push(`- ${t.program ?? '?'}${t.event ? ` ${t.event}` : ''}${t.line ? ` line ${t.line}` : ''}` +
                                `${t.calls !== undefined ? ` calls=${t.calls}` : ''}` +
                                `${t.grossTime !== undefined ? ` gross=${t.grossTime}` : ''}` +
                                `${t.netTime !== undefined ? ` net=${t.netTime}` : ''}` +
                                `${t.tableName ? ` ${t.tableName}` : ''}`);
                        }
                        if (d.raw !== undefined) {
                            lines.push('', String(d.raw));
                            if (d.rawTruncated)
                                lines.push('… (raw view truncated)');
                        }
                        return text(lines.join('\n'));
                    }
                    // gateway detail
                    const lines = [
                        `Gateway error [${d.code ?? d.type ?? '?'}] ${d.message ?? d.shortText ?? ''}` +
                            `${d.transactionId ? ` (transaction ${d.transactionId})` : ''}`,
                        `${[
                            d.timestamp || d.dateTime ? `when: ${d.timestamp ?? d.dateTime}` : '',
                            d.user ? `user: ${d.user}` : '',
                            d.client ? `client: ${d.client}` : '',
                            d.requestKind ? `request: ${d.requestKind}` : '',
                        ]
                            .filter(Boolean)
                            .join(', ')}`,
                    ];
                    if (d.service && (d.service.serviceName || d.service.namespace)) {
                        lines.push(`service: ${d.service.namespace ?? ''}${d.service.namespace ? '.' : ''}${d.service.serviceName ?? ''}` +
                            `${d.service.serviceVersion ? ` v${d.service.serviceVersion}` : ''}`);
                    }
                    if (d.errorInfo)
                        lines.push('', d.errorInfo);
                    if ((d.exceptions ?? []).length > 0) {
                        lines.push('', 'exceptions:');
                        for (const ex of d.exceptions ?? []) {
                            lines.push(`- ${ex.type ?? '?'}${ex.text ? `: ${ex.text}` : ''}${ex.raiseLocation ? ` (raised at ${ex.raiseLocation})` : ''}`);
                        }
                    }
                    if ((d.sourceLines ?? []).length > 0) {
                        lines.push('', `source (error at line ${d.errorLine ?? '?'}):`);
                        for (const l of d.sourceLines ?? [])
                            lines.push(`${l.isError ? '>' : ' '} ${l.number ?? '?'}: ${l.content}`);
                    }
                    if ((d.callStack ?? []).length > 0) {
                        lines.push('', 'call stack:');
                        for (const f of d.callStack ?? []) {
                            lines.push(`- ${f.event ?? '?'} ${f.program ?? '?'}${f.name ? ` ${f.name}` : ''}${f.line ? ` line ${f.line}` : ''}`);
                        }
                    }
                    return text(lines.join('\n'));
                },
            },
            isConcurrencySafe: () => true,
            execute: async (args, exec) => {
                const entry = await registry.require(destinationOf(args), sessionCwd(exec));
                const source = String(args.source);
                // ---- shared filter notes (no server-side object filter anywhere;
                // dump/gateway are all error-level, trace/sqlm carry no severity) ----
                const notes = [];
                const severity = optStr(args.severity);
                if (severity && severity !== 'all') {
                    if (source === 'dump' || source === 'gateway') {
                        if (severity !== 'error') {
                            notes.push(`this source only contains 'error' severity entries (severity='${severity}' ignored)`);
                        }
                    }
                    else {
                        notes.push(`source '${source}' has no severity levels (severity='${severity}' ignored)`);
                    }
                }
                const objectFilter = optStr(args.object)?.trim();
                if (objectFilter) {
                    notes.push(`object='${objectFilter}' filter applied client-side (this source has no server-side object filter)`);
                }
                if ((source === 'trace' || source === 'sqlm') && (optStr(args.from) || optStr(args.to))) {
                    notes.push(`from/to are not applicable to source '${source}' (ignored)`);
                }
                if (source === 'sqlm' && optStr(args.user)) {
                    notes.push("user filter is not applicable to source 'sqlm' (ignored)");
                }
                if (source === 'dump') {
                    // ---- one dump in full --------------------------------------------
                    const dumpId = (optStr(args.id) ?? optStr(args.dumpId))?.trim();
                    if (dumpId) {
                        const view = (optStr(args.view) ?? 'default');
                        let detail = await entry.client.getDump(dumpId, { view, signal: exec.signal });
                        let fallbackNote;
                        // Restricted ADT profiles (verified on an S/4HANA sandbox) serve the
                        // default view as a METADATA-ONLY document — root attributes plus a
                        // chapter index; all human-readable analysis lives in /formatted.
                        // Detect that shape and transparently fall back so the caller always
                        // gets the actual error analysis.
                        if (view === 'default' && detail.sections.length === 0 && detail.raw === undefined) {
                            const fallback = await entry.client
                                .getDump(dumpId, { view: 'formatted', signal: exec.signal })
                                .catch(() => undefined);
                            if (fallback) {
                                detail = fallback;
                                fallbackNote = 'default view carries only metadata on this backend — fell back to the formatted (plain-text) view';
                            }
                        }
                        // ST22 raw views can be enormous — cap what enters the context (audit P3).
                        const MAX_RAW_CHARS = 8_000;
                        const raw = detail.raw;
                        const truncated = raw !== undefined && raw.length > MAX_RAW_CHARS;
                        const cappedRaw = raw === undefined ? undefined : truncated ? raw.slice(0, MAX_RAW_CHARS) : raw;
                        const detailNote = [fallbackNote, ...notes].filter(Boolean).join('; ') || undefined;
                        const title = detail.title ?? 'ABAP runtime dump';
                        return {
                            source,
                            mode: 'detail',
                            count: 1,
                            note: detailNote,
                            entries: [
                                {
                                    id: detail.id,
                                    source,
                                    severity: 'error',
                                    message: title,
                                    extra: { view: detail.view },
                                },
                            ],
                            detail: definedOnly({
                                id: detail.id,
                                source,
                                severity: 'error',
                                message: title,
                                title: detail.title,
                                view: detail.view,
                                sections: detail.sections.map((s) => ({ name: s.name, value: s.value })),
                                raw: cappedRaw,
                                rawTruncated: truncated || undefined,
                                note: detailNote,
                            }),
                        };
                    }
                    // ---- the feed -----------------------------------------------------
                    const clamp = clampWithNote(Number(args.top ?? 20), 1, 100, 'top');
                    const skip = Math.max(Number(args.skip ?? 0) || 0, 0);
                    if (clamp.note)
                        notes.push(clamp.note);
                    let dumps;
                    try {
                        // Fetch ONE row beyond the cap: it distinguishes "exactly `top`
                        // dumps" from "a full page — there are more", which the feed cannot
                        // express (counting the rest would cost another request).
                        dumps = await entry.client.listDumps({
                            user: optStr(args.user),
                            from: optStr(args.from) ? normalizeStamp(String(args.from), 'from') : undefined,
                            to: optStr(args.to) ? normalizeStamp(String(args.to), 'to') : undefined,
                            top: clamp.value + 1,
                            skip: skip > 0 ? skip : undefined,
                            signal: exec.signal,
                        });
                    }
                    catch (error) {
                        // Old / restricted profiles may not ship the runtime-dumps service.
                        if (isAdtServiceUnavailable(error)) {
                            throw new Error(`Runtime dumps are not available on destination '${entry.config.name}' (HTTP ${error.status}) — ` +
                                'this ADT profile does not expose the /runtime/dumps service (BASIS < 7.5x). ' +
                                'Analyze errors from the run output / unit test messages instead.');
                        }
                        throw error;
                    }
                    const hasMore = dumps.length > clamp.value;
                    if (hasMore) {
                        notes.push(showingUnknownTotal(clamp.value, 'top', `page with skip=${skip + clamp.value} or narrow by user / from / to`));
                        dumps = dumps.slice(0, clamp.value);
                    }
                    let entries = dumps.map((d) => definedOnly({
                        id: d.id,
                        source,
                        severity: 'error',
                        timestamp: d.updatedAt,
                        user: d.user,
                        code: d.category,
                        message: d.title,
                        extra: definedOnly({ title: d.title, category: d.category }),
                    }));
                    if (objectFilter)
                        entries = filterByObject(entries, objectFilter);
                    return {
                        source,
                        mode: 'list',
                        count: entries.length,
                        note: notes.length ? notes.join('; ') : undefined,
                        entries,
                    };
                }
                // ---- source === 'trace' (ABAP profiler, ST12) ------------------------
                if (source === 'trace') {
                    const traceIdArg = optStr(args.id)?.trim();
                    if (traceIdArg) {
                        const traceId = extractTraceId(traceIdArg) ?? (/^[A-Za-z0-9_-]+$/.test(traceIdArg) ? traceIdArg : undefined);
                        if (!traceId) {
                            throw new Error('adt_log_read: trace `id` must be a trace id (or trace URI with /runtime/traces/abaptraces/<id>) from the feed');
                        }
                        const viewRaw = optStr(args.view);
                        const traceTool = viewRaw === 'statements' || viewRaw === 'dbAccesses' || viewRaw === 'hitlist'
                            ? viewRaw
                            : 'hitlist';
                        if (viewRaw && viewRaw !== traceTool) {
                            notes.push(`view '${viewRaw}' is not a trace analysis view — using 'hitlist'`);
                        }
                        let res;
                        try {
                            res = await entry.client.rawGet(`/sap/bc/adt/runtime/traces/abaptraces/${encodeURIComponent(traceId)}/${traceTool}`, { accept: 'application/xml', signal: exec.signal });
                        }
                        catch (error) {
                            const status = error?.status;
                            if (isUnavailableLike(error)) {
                                throw new Error(`ABAP trace analysis is not available on destination '${entry.config.name}' (HTTP ${status}) — ` +
                                    'this ADT profile does not expose /runtime/traces/abaptraces/<id>/<tool> (or the trace file is gone). ' +
                                    'List traces first with source:"trace" (no id).');
                            }
                            throw error;
                        }
                        const MAX_RAW_CHARS = 8_000;
                        const truncated = res.text.length > MAX_RAW_CHARS;
                        const raw = truncated ? res.text.slice(0, MAX_RAW_CHARS) : res.text;
                        const parsedEntries = parseTraceAnalysis(res.text);
                        const noteText = notes.length ? notes.join('; ') : undefined;
                        return {
                            source,
                            mode: 'detail',
                            count: 1,
                            note: noteText,
                            entries: [
                                {
                                    id: traceId,
                                    source,
                                    message: `ABAP trace ${traceId} (${traceTool})`,
                                    extra: { view: traceTool },
                                },
                            ],
                            detail: definedOnly({
                                id: traceId,
                                source,
                                view: traceTool,
                                message: `ABAP trace ${traceId} (${traceTool})`,
                                entries: parsedEntries.length ? parsedEntries : undefined,
                                raw,
                                rawTruncated: truncated || undefined,
                                note: noteText,
                            }),
                        };
                    }
                    // trace-file list (Atom feed)
                    const clamp = clampWithNote(Number(args.top ?? 20), 1, 100, 'top');
                    const skip = Math.max(Number(args.skip ?? 0) || 0, 0);
                    if (clamp.note)
                        notes.push(clamp.note);
                    const user = optStr(args.user)?.trim();
                    if (user && !/^[A-Za-z0-9_@.$-]+$/.test(user)) {
                        throw new Error('adt_log_read: user filter contains unsupported characters');
                    }
                    const fetchTop = clamp.value + skip + 1;
                    let path = `/sap/bc/adt/runtime/traces/abaptraces?$top=${fetchTop}`;
                    if (user)
                        path += `&user=${encodeURIComponent(user)}`;
                    let res;
                    try {
                        res = await entry.client.rawGet(path, { accept: 'application/atom+xml;type=feed', signal: exec.signal });
                    }
                    catch (error) {
                        if (isUnavailableLike(error)) {
                            throw new Error(`ABAP trace list is not available on destination '${entry.config.name}' ` +
                                `(HTTP ${error.status}) — this ADT profile does not expose ` +
                                '/runtime/traces/abaptraces.');
                        }
                        throw error;
                    }
                    const all = parseTraceFeed(res.text);
                    const hasMore = all.length > skip + clamp.value;
                    const page = all.slice(skip, skip + clamp.value);
                    if (hasMore) {
                        notes.push(showingUnknownTotal(clamp.value, 'top', `page with skip=${skip + clamp.value} or narrow by user`));
                    }
                    if (all.length === 0) {
                        notes.push('no ABAP trace files found — record and keep a trace with ST12 / ABAP Profiler first');
                    }
                    let traceEntries = page;
                    if (objectFilter)
                        traceEntries = filterByObject(traceEntries, objectFilter);
                    return {
                        source,
                        mode: 'list',
                        count: traceEntries.length,
                        note: notes.length ? notes.join('; ') : undefined,
                        entries: traceEntries,
                    };
                }
                // ---- source === 'sqlm' (SQL Monitor marker XML) ----------------------
                if (source === 'sqlm') {
                    if (optStr(args.id)) {
                        throw new Error("adt_log_read: source 'sqlm' has no detail form — omit id (the SQLM snapshot list is the whole answer)");
                    }
                    const clamp = clampWithNote(Number(args.top ?? 20), 1, 100, 'top');
                    const skip = Math.max(Number(args.skip ?? 0) || 0, 0);
                    if (clamp.note)
                        notes.push(clamp.note);
                    let res;
                    try {
                        res = await entry.client.rawGet('/sap/bc/adt/sqlm/data?object_type=SQLM&source_name=ALL', {
                            accept: 'application/vnd.sap.bc.adt.tools.sqlm.marker.v1+xml',
                            signal: exec.signal,
                        });
                    }
                    catch (error) {
                        if (isUnavailableLike(error)) {
                            throw new Error(`SQL Monitor data is not available on destination '${entry.config.name}' ` +
                                `(HTTP ${error.status}) — this ADT profile does not expose /sqlm/data ` +
                                '(or rejected the SQLM marker Accept header).');
                        }
                        throw error;
                    }
                    if (!/sqlmAdtData/.test(res.text)) {
                        throw new Error('adt_log_read: unexpected SQLM response (missing sqlmAdtData root)');
                    }
                    const all = parseSqlmData(res.text);
                    const page = all.slice(skip, skip + clamp.value);
                    const hasMore = all.length > skip + clamp.value;
                    if (hasMore) {
                        notes.push(`showing ${page.length} of ${all.length} SQLM entries — raise top or page with skip=${skip + clamp.value}`);
                    }
                    if (all.length === 0) {
                        notes.push('no SQLM snapshot data (aggregatedData / nonAggregatedData empty) — run SQLM (transaction SQLM) and keep a snapshot first');
                    }
                    let sqlmEntries = page;
                    if (objectFilter)
                        sqlmEntries = filterByObject(sqlmEntries, objectFilter);
                    return {
                        source,
                        mode: 'list',
                        count: sqlmEntries.length,
                        note: notes.length ? notes.join('; ') : undefined,
                        entries: sqlmEntries,
                    };
                }
                // ---- source === 'gateway' -------------------------------------------
                const idArg = optStr(args.id)?.trim();
                let type = optStr(args.type)?.trim();
                let transactionId = optStr(args.transactionId)?.trim();
                if (idArg) {
                    const slash = idArg.indexOf('/');
                    const parsedType = slash > 0 ? idArg.slice(0, slash) : undefined;
                    const parsedTx = slash > 0 ? idArg.slice(slash + 1) : undefined;
                    if (!parsedType || !parsedTx) {
                        throw new Error("adt_log_read: reading one gateway error needs `id` in the form '<type>/<transactionId>' " +
                            '(or BOTH `type` and `transactionId`) — take both from the feed entry');
                    }
                    type = parsedType;
                    transactionId = parsedTx;
                }
                if (type || transactionId) {
                    if (!type || !transactionId) {
                        throw new Error('adt_log_read: reading one gateway error needs BOTH type and transactionId ' +
                            "(or `id` in the form '<type>/<transactionId>') (from the feed)");
                    }
                    let detail;
                    try {
                        detail = await entry.client.getGatewayError(type, transactionId, { signal: exec.signal });
                    }
                    catch (error) {
                        if (isAdtServiceUnavailable(error)) {
                            throw new Error(`The gateway error log is not available on destination '${entry.config.name}' (HTTP ${error.status}) — ` +
                                'this ADT profile does not expose /gw/errorlog. Analyze the OData failure from adt_log_read ' +
                                "{source:'dump'} / ATC instead.");
                        }
                        throw error;
                    }
                    const detailType = detail.type || type;
                    const detailTx = detail.transactionId || transactionId;
                    const id = `${detailType}/${detailTx}`;
                    return {
                        source,
                        mode: 'detail',
                        count: 1,
                        note: notes.length ? notes.join('; ') : undefined,
                        entries: [
                            definedOnly({
                                id,
                                source,
                                severity: 'error',
                                timestamp: detail.dateTime,
                                user: detail.user,
                                code: detailType,
                                message: detail.shortText,
                                extra: definedOnly({
                                    transactionId: detailTx,
                                    package: detail.package,
                                    applicationComponent: detail.applicationComponent,
                                    client: detail.client,
                                    requestKind: detail.requestKind,
                                }),
                            }),
                        ],
                        detail: definedOnly({
                            id,
                            source,
                            severity: 'error',
                            message: detail.shortText,
                            type: detailType,
                            transactionId: detailTx,
                            shortText: detail.shortText,
                            package: detail.package,
                            applicationComponent: detail.applicationComponent,
                            dateTime: detail.dateTime,
                            user: detail.user,
                            client: detail.client,
                            requestKind: detail.requestKind,
                            service: detail.serviceInfo && (detail.serviceInfo.serviceName || detail.serviceInfo.namespace)
                                ? {
                                    namespace: detail.serviceInfo.namespace,
                                    serviceName: detail.serviceInfo.serviceName,
                                    serviceVersion: detail.serviceInfo.serviceVersion,
                                    groupId: detail.serviceInfo.groupId,
                                    serviceRepository: detail.serviceInfo.serviceRepository,
                                    destination: detail.serviceInfo.destination,
                                }
                                : undefined,
                            errorInfo: detail.errorInfo,
                            exceptions: detail.exceptions.map((ex) => ({
                                type: ex.type,
                                text: ex.text,
                                raiseLocation: ex.raiseLocation,
                            })),
                            sourceLines: detail.sourceLines.map((l) => ({
                                number: l.number,
                                content: l.content,
                                isError: l.isError || undefined,
                            })),
                            errorLine: detail.errorLine,
                            callStack: detail.callStack.map((f) => ({
                                number: f.number,
                                event: f.event,
                                program: f.program,
                                name: f.name,
                                line: f.line,
                            })),
                        }),
                    };
                }
                // ---- the gateway feed ------------------------------------------------
                const clamp = clampWithNote(Number(args.top ?? 20), 1, 100, 'top');
                const skip = Math.max(Number(args.skip ?? 0) || 0, 0);
                if (clamp.note)
                    notes.push(clamp.note);
                let errors;
                try {
                    errors = await entry.client.listGatewayErrors({
                        user: optStr(args.user),
                        from: optStr(args.from) ? normalizeStamp(String(args.from), 'from') : undefined,
                        to: optStr(args.to) ? normalizeStamp(String(args.to), 'to') : undefined,
                        top: clamp.value + 1,
                        skip: skip > 0 ? skip : undefined,
                        signal: exec.signal,
                    });
                }
                catch (error) {
                    if (isAdtServiceUnavailable(error)) {
                        throw new Error(`The gateway error log is not available on destination '${entry.config.name}' (HTTP ${error.status}) — ` +
                            'this ADT profile does not expose /gw/errorlog. Analyze the OData failure from adt_log_read ' +
                            "{source:'dump'} / ATC instead.");
                    }
                    throw error;
                }
                const hasMore = errors.length > clamp.value;
                if (hasMore) {
                    notes.push(showingUnknownTotal(clamp.value, 'top', `page with skip=${skip + clamp.value} or narrow by user / from / to`));
                    errors = errors.slice(0, clamp.value);
                }
                let entries = errors.map((e) => definedOnly({
                    id: `${e.type}/${e.transactionId}`,
                    source,
                    severity: 'error',
                    timestamp: e.dateTime,
                    user: e.user,
                    code: e.type,
                    message: e.shortText,
                    extra: definedOnly({
                        transactionId: e.transactionId,
                        package: e.package,
                        applicationComponent: e.applicationComponent,
                        client: e.client,
                        requestKind: e.requestKind,
                    }),
                }));
                if (objectFilter)
                    entries = filterByObject(entries, objectFilter);
                return {
                    source,
                    mode: 'list',
                    count: entries.length,
                    note: notes.length ? notes.join('; ') : undefined,
                    entries,
                };
            },
        }),
    ];
}
/** Case-insensitive match of the CLIENT-side object filter against message/code/extra. */
function filterByObject(entries, needle) {
    const lower = needle.toLowerCase();
    return entries.filter((e) => {
        const hay = [e.message, e.code, e.object, ...Object.values(e.extra ?? {}).map((v) => String(v ?? ''))]
            .join(' ')
            .toLowerCase();
        return hay.includes(lower);
    });
}
/** 404/405/406 means the profile does not expose the service (or rejected the Accept type). */
function isUnavailableLike(error) {
    return (isAdtServiceUnavailable(error) ||
        (typeof error === 'object' && error !== null && error.status === 406));
}
/** Decode the XML entities SAP responses use. */
function decodeXml(value) {
    return value
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');
}
/** Strip tags and decode entities to approximate inner text. */
function stripTags(value) {
    return decodeXml(value.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}
/** Text content of the first element matching `localName` (any namespace prefix). */
function xmlText(xml, localName) {
    const re = new RegExp(`<(?:[A-Za-z0-9_-]+:)?${localName}\\b[^>]*>([\\s\\S]*?)</(?:[A-Za-z0-9_-]+:)?${localName}>`);
    const m = re.exec(xml);
    if (!m)
        return undefined;
    const content = stripTags(m[1]);
    return content || undefined;
}
/** Attributes of one opening tag (quoted values only; namespace prefixes kept). */
function parseAttrs(tag) {
    const out = {};
    const body = tag.replace(/^<[A-Za-z0-9_.:-]+/, '').replace(/\/?\s*>$/, '');
    const re = /([A-Za-z0-9_.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(body)))
        out[m[1]] = decodeXml(m[2] ?? m[3] ?? '');
    return out;
}
/** Attribute lookup ignoring a namespace prefix on the attribute name. */
function attrValue(attrs, local) {
    if (attrs[local] !== undefined)
        return attrs[local];
    for (const [k, v] of Object.entries(attrs))
        if (k.endsWith(`:${local}`))
            return v;
    return undefined;
}
/** Pull a trace id out of a feed id/link (URI segment or 32-hex id). */
function extractTraceId(value) {
    const uri = /\/runtime\/traces\/abaptraces\/([^/?#\s"']+)/i.exec(value);
    if (uri && /^[A-Za-z0-9_-]{8,}$/.test(uri[1]))
        return uri[1];
    const hex = /\b([A-Fa-f0-9]{32})\b/.exec(value);
    if (hex)
        return hex[1];
    return undefined;
}
/** Parse the ABAP trace Atom feed into unified entries. */
function parseTraceFeed(xml) {
    const out = [];
    const entryRe = /<(?:[A-Za-z0-9_-]+:)?entry\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?entry>/g;
    let m;
    let index = 0;
    while ((m = entryRe.exec(xml))) {
        index++;
        const block = m[1];
        const idText = xmlText(block, 'id');
        const title = xmlText(block, 'title');
        const summary = xmlText(block, 'summary');
        const updated = xmlText(block, 'updated');
        const authorBlock = /<(?:[A-Za-z0-9_-]+:)?author\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?author>/.exec(block);
        const author = authorBlock ? xmlText(authorBlock[1], 'name') : undefined;
        const linkTag = /<(?:[A-Za-z0-9_-]+:)?link\b[^>]*>/.exec(block);
        const link = linkTag ? attrValue(parseAttrs(linkTag[0]), 'href') : undefined;
        const traceTag = /<(?:[A-Za-z0-9_-]+:)?trace\b[^>]*>/.exec(block);
        const traceAttrs = traceTag ? parseAttrs(traceTag[0]) : {};
        const startTime = attrValue(traceAttrs, 'startTime');
        const endTime = attrValue(traceAttrs, 'endTime');
        const duration = attrValue(traceAttrs, 'duration');
        const processType = attrValue(traceAttrs, 'processType');
        const objectType = attrValue(traceAttrs, 'objectType');
        const status = attrValue(traceAttrs, 'status');
        const id = extractTraceId(link ?? '') ?? extractTraceId(idText ?? '') ?? idText ?? link ?? `trace-${index}`;
        out.push(definedOnly({
            id,
            source: 'trace',
            timestamp: startTime ?? updated,
            user: author,
            object: objectType,
            message: title ?? summary ?? `ABAP trace ${id}`,
            extra: definedOnly({
                summary,
                link,
                startTime,
                endTime,
                duration,
                processType,
                objectType,
                status,
            }),
        }));
    }
    return out;
}
/** Parse hitlist `entry` elements (program/event/line/grossTime/netTime/calls/percentage). */
function parseTraceAnalysis(xml) {
    const out = [];
    const entryRe = /<(?:[A-Za-z0-9_-]+:)?entry\b[^>]*?\/?>/g;
    let m;
    while ((m = entryRe.exec(xml))) {
        const attrs = parseAttrs(m[0]);
        const program = attrValue(attrs, 'program');
        const event = attrValue(attrs, 'event');
        const statement = attrValue(attrs, 'statement');
        const tableName = attrValue(attrs, 'tableName');
        if (!program && !event && !statement && !tableName)
            continue;
        const num = (v) => {
            if (v === undefined || v === '')
                return undefined;
            const n = Number(v);
            return Number.isFinite(n) ? n : undefined;
        };
        out.push(definedOnly({
            program,
            event,
            line: num(attrValue(attrs, 'line')),
            grossTime: num(attrValue(attrs, 'grossTime')),
            netTime: num(attrValue(attrs, 'netTime')),
            calls: num(attrValue(attrs, 'calls')),
            percentage: num(attrValue(attrs, 'percentage')),
            statement,
            tableName,
            operation: attrValue(attrs, 'operation'),
            recordCount: num(attrValue(attrs, 'recordCount')),
        }));
    }
    return out;
}
/** Inner XML of the first container element `local` (self-closing → ''). */
function containerInner(xml, local) {
    const open = new RegExp(`<((?:[A-Za-z0-9_-]+:)?${local})\\b([^>]*)>`).exec(xml);
    if (!open)
        return undefined;
    if ((open[2] ?? '').trim().endsWith('/'))
        return '';
    const closeRe = new RegExp(`</(?:[A-Za-z0-9_-]+:)?${local}\\s*>`);
    const rest = xml.slice(open.index + open[0].length);
    const close = closeRe.exec(rest);
    return close ? rest.slice(0, close.index) : rest;
}
/** Direct child elements (name/open tag/inner XML) of a fragment. */
function directChildElements(xml) {
    const out = [];
    let i = 0;
    while (i < xml.length) {
        const lt = xml.indexOf('<', i);
        if (lt < 0)
            break;
        if (xml.startsWith('<!--', lt) || xml.startsWith('<?', lt)) {
            const gt = xml.indexOf('>', lt);
            if (gt < 0)
                break;
            i = gt + 1;
            continue;
        }
        const gt = xml.indexOf('>', lt);
        if (gt < 0)
            break;
        const open = xml.slice(lt, gt + 1);
        if (/^<\//.test(open)) {
            i = gt + 1;
            continue;
        }
        const nameMatch = /^<([A-Za-z0-9_.:-]+)/.exec(open);
        const name = nameMatch?.[1];
        if (!name) {
            i = gt + 1;
            continue;
        }
        if (/\/\s*>$/.test(open)) {
            out.push({ name, open, inner: '' });
            i = gt + 1;
            continue;
        }
        const local = name.includes(':') ? name.split(':').pop() : name;
        const closeRe = new RegExp(`</(?:[A-Za-z0-9_-]+:)?${local}\\s*>`, 'g');
        closeRe.lastIndex = gt + 1;
        const close = closeRe.exec(xml);
        if (!close) {
            out.push({ name, open, inner: xml.slice(gt + 1) });
            break;
        }
        out.push({ name, open, inner: xml.slice(gt + 1, close.index) });
        i = close.index + close[0].length;
    }
    return out;
}
/** Parse SQLM marker XML: direct children of aggregatedData/nonAggregatedData. */
function parseSqlmData(xml) {
    const out = [];
    let seq = 0;
    const collect = (bucket, inner) => {
        for (const el of directChildElements(inner)) {
            seq++;
            const attrs = parseAttrs(el.open);
            const tag = el.name.includes(':') ? el.name.split(':').pop() : el.name;
            const text = stripTags(el.inner);
            const id = attrValue(attrs, 'id') ??
                attrValue(attrs, 'name') ??
                attrValue(attrs, 'snapshot') ??
                attrValue(attrs, 'uri') ??
                `${bucket}#${seq}`;
            const message = attrValue(attrs, 'title') ?? attrValue(attrs, 'description') ?? (text ? text.slice(0, 200) : tag);
            const extra = { bucket, tag };
            for (const [k, v] of Object.entries(attrs))
                extra[k] = v;
            if (text)
                extra.text = text.slice(0, 1000);
            out.push({ id, source: 'sqlm', message, extra });
        }
    };
    const aggregated = containerInner(xml, 'aggregatedData');
    if (aggregated !== undefined)
        collect('aggregatedData', aggregated);
    const nonAggregated = containerInner(xml, 'nonAggregatedData');
    if (nonAggregated !== undefined)
        collect('nonAggregatedData', nonAggregated);
    return out;
}
//# sourceMappingURL=logread.js.map