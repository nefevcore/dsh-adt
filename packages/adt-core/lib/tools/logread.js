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
 * Read-only, zero policy gate: it never writes SAP state. The old invariants
 * survive unchanged: dump detail raw cap (8,000 chars) + metadata-only →
 * formatted fallback; full-page detection via top+1; honest "showing N, and
 * there may be more" note; gateway needs BOTH type and transactionId.
 *
 * v1.1 sources (trace / sqlm) are not implemented yet.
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
            description: 'Unified READ-ONLY log / error reader. `source:"dump"` = ABAP runtime dumps (short dumps, ST22): ' +
                'WITHOUT `id` the filtered feed (user, from/to, top/skip); WITH `id` (the feed dump id) one dump in `view` ' +
                'default (structured sections: error type, program, user, error analysis) / summary (HTML overview) / ' +
                'formatted (plain-text analysis). `source:"gateway"` = SAP Gateway error log (OData / ICF request failures): ' +
                'WITHOUT `id` the filtered feed; WITH `id` (or BOTH `type` and `transactionId`) one error in full — failing ' +
                'service info, raised exceptions, source excerpt around the error line, ABAP call stack. ' +
                'Returns one unified shape {source, mode, count, note?, entries[], detail?}. ' +
                'Also covers the log keywords trace, SQLM and application log (SLG1) — those sources are planned (v1.1), ' +
                'use `adt_call` for raw endpoints until then. Read-only; use after a run fails to pull the actual error.',
            parameters: {
                source: {
                    type: 'string',
                    required: true,
                    enum: ['dump', 'gateway'],
                    description: "Log source (required): 'dump' = ST22 short dumps; 'gateway' = SAP Gateway error log (OData/ICF).",
                },
                id: {
                    type: 'string',
                    description: "Detail mode key: dump = the dump id from the feed; gateway = '<type>/<transactionId>'. Omit for the list.",
                },
                view: {
                    type: 'string',
                    enum: ['default', 'summary', 'formatted'],
                    description: "dump detail: representation (default: structured sections).",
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
                            lines.push(`- [${e.severity ?? 'info'}] ${e.message} — id="${e.id}"` +
                                `${e.timestamp ? ` @ ${e.timestamp}` : ''}${e.user ? ` by ${e.user}` : ''}` +
                                `${e.code ? ` [${e.code}]` : ''}`);
                            const extra = e.extra ?? {};
                            if (typeof extra.package === 'string' && extra.package)
                                lines.push(`    package: ${extra.package}`);
                        }
                        if ((value.entries ?? []).length === 0) {
                            lines.push(`(no ${value.source} log entries match the filters — a clean system or wrong user/range)`);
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
                // ---- shared filter notes (v1 sources are all error-level, no
                // server-side object filter) -----------------------------------------
                const notes = [];
                const severity = optStr(args.severity);
                if (severity && severity !== 'error' && severity !== 'all') {
                    notes.push(`this source only contains 'error' severity entries (severity='${severity}' ignored)`);
                }
                const objectFilter = optStr(args.object)?.trim();
                if (objectFilter) {
                    notes.push(`object='${objectFilter}' filter applied client-side (this source has no server-side object filter)`);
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
//# sourceMappingURL=logread.js.map