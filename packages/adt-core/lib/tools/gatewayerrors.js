/**
 * adt_gateway_errors — the SAP Gateway error log (the /sap/bc/adt/gw/errorlog
 * feed), the OData-facing sibling of adt_dumps: where adt_dumps answers "the
 * ABAP runtime died — why", this answers "the OData/ICF request died — why".
 *
 * Consolidation follows the adt_dumps precedent: ONE tool — no `type` +
 * `transactionId` = the filtered feed, both = one error in full (service info,
 * error context + exceptions, source excerpt around the error line, ABAP call
 * stack). Read-only, no policy.
 */
import { defineTool } from '../tooldef.js';
import { sessionCwd, DESTINATION_PARAM, clampWithNote, destinationOf, isAdtServiceUnavailable, optStr, showingUnknownTotal, text, } from './common.js';
/** `YYYYMMDD` / `YYYYMMDDHHMMSS` sanity for the time-range filters. */
function normalizeStamp(value, label) {
    const trimmed = value.trim();
    if (!/^\d{8}(\d{6})?$/.test(trimmed)) {
        throw new Error(`adt_gateway_errors: ${label} must be YYYYMMDD or YYYYMMDDHHMMSS, got '${value}'`);
    }
    return trimmed;
}
export function gatewayErrorTools(deps) {
    const { registry } = deps;
    return [
        defineTool({
            name: 'adt_gateway_errors',
            access: 'read',
            description: 'List SAP Gateway error log entries (OData/ICF request failures) from the target system, or read one in full — ' +
                'the OData counterpart of adt_dumps. Use when an OData service / service binding / ICF request fails and the ' +
                'short-dump feed shows nothing. WITHOUT `type`+`transactionId`: the filtered feed — filter by user, time range ' +
                '(from/to, YYYYMMDD or YYYYMMDDHHMMSS) and page with top/skip. WITH `type` AND `transactionId` (both from the ' +
                'feed): one error in full — failing service info (namespace, name, version, group), error context with raised ' +
                'exceptions, the source excerpt around the error line, and the ABAP call stack. Read-only.',
            parameters: {
                type: {
                    type: 'string',
                    description: 'One error in full: the entry type (feed `type` field). Requires `transactionId` too. Omit to list.',
                },
                transactionId: {
                    type: 'string',
                    description: 'One error in full: the transaction id (feed `transactionId` field). Requires `type` too.',
                },
                user: { type: 'string', description: 'Feed: only errors of this user (default: all users).' },
                from: { type: 'string', description: 'Feed: time-range start, YYYYMMDD or YYYYMMDDHHMMSS.' },
                to: { type: 'string', description: 'Feed: time-range end, YYYYMMDD or YYYYMMDDHHMMSS.' },
                top: { type: 'integer', description: 'Feed: max entries to return (default 20, clamped to 1–100).' },
                skip: { type: 'integer', description: 'Feed: skip the first N feed entries (server-side paging).' },
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        // feed shape
                        count: { type: 'integer' },
                        note: { type: 'string' },
                        errors: {
                            type: 'array',
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    type: { type: 'string', required: true },
                                    transactionId: { type: 'string', required: true },
                                    shortText: { type: 'string', required: true },
                                    package: { type: 'string' },
                                    applicationComponent: { type: 'string' },
                                    dateTime: { type: 'string' },
                                    user: { type: 'string' },
                                    client: { type: 'string' },
                                    requestKind: { type: 'string' },
                                },
                            },
                        },
                        // one-error shape
                        detail: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                type: { type: 'string', required: true },
                                transactionId: { type: 'string', required: true },
                                shortText: { type: 'string', required: true },
                                package: { type: 'string' },
                                applicationComponent: { type: 'string' },
                                dateTime: { type: 'string' },
                                user: { type: 'string' },
                                client: { type: 'string' },
                                requestKind: { type: 'string' },
                                service: {
                                    type: 'object',
                                    additionalProperties: false,
                                    properties: {
                                        namespace: { type: 'string' },
                                        serviceName: { type: 'string' },
                                        serviceVersion: { type: 'string' },
                                        groupId: { type: 'string' },
                                        serviceRepository: { type: 'string' },
                                        destination: { type: 'string' },
                                    },
                                },
                                errorInfo: { type: 'string' },
                                exceptions: {
                                    type: 'array',
                                    items: {
                                        type: 'object',
                                        additionalProperties: false,
                                        properties: {
                                            type: { type: 'string' },
                                            text: { type: 'string' },
                                            raiseLocation: { type: 'string' },
                                        },
                                    },
                                },
                                sourceLines: {
                                    type: 'array',
                                    items: {
                                        type: 'object',
                                        additionalProperties: false,
                                        properties: {
                                            number: { type: 'integer' },
                                            content: { type: 'string', required: true },
                                            isError: { type: 'boolean' },
                                        },
                                    },
                                },
                                errorLine: { type: 'integer' },
                                callStack: {
                                    type: 'array',
                                    items: {
                                        type: 'object',
                                        additionalProperties: false,
                                        properties: {
                                            number: { type: 'integer' },
                                            event: { type: 'string' },
                                            program: { type: 'string' },
                                            name: { type: 'string' },
                                            line: { type: 'integer' },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                render: (_args, value) => {
                    if (value.errors !== undefined) {
                        const lines = [`Gateway errors (${value.count}):`];
                        for (const e of value.errors) {
                            lines.push(`- [${e.type}] ${e.shortText} — type="${e.type}" transactionId="${e.transactionId}"` +
                                `${e.dateTime ? ` @ ${e.dateTime}` : ''}${e.user ? ` by ${e.user}` : ''}`);
                            if (e.package)
                                lines.push(`    package: ${e.package}`);
                        }
                        if (value.errors.length === 0)
                            lines.push('(no gateway errors match the filters — a clean gateway or wrong user/range)');
                        if (value.note)
                            lines.push(`Note: ${value.note}`);
                        return text(lines.join('\n'));
                    }
                    const d = value.detail;
                    const lines = [
                        `Gateway error [${d.type}] ${d.shortText} (transaction ${d.transactionId})`,
                        `${[d.dateTime ? `when: ${d.dateTime}` : '', d.user ? `user: ${d.user}` : '', d.client ? `client: ${d.client}` : '', d.requestKind ? `request: ${d.requestKind}` : '']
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
                // ---- one error in full ----------------------------------------------
                const type = optStr(args.type)?.trim();
                const transactionId = optStr(args.transactionId)?.trim();
                if (type || transactionId) {
                    if (!type || !transactionId) {
                        throw new Error('adt_gateway_errors: reading one error needs BOTH type and transactionId (from the feed)');
                    }
                    let detail;
                    try {
                        detail = await entry.client.getGatewayError(type, transactionId, { signal: exec.signal });
                    }
                    catch (error) {
                        if (isAdtServiceUnavailable(error)) {
                            throw new Error(`The gateway error log is not available on destination '${entry.config.name}' (HTTP ${error.status}) — ` +
                                'this ADT profile does not expose /gw/errorlog. Analyze the OData failure from adt_dumps / ATC instead.');
                        }
                        throw error;
                    }
                    return {
                        detail: {
                            type: detail.type || type,
                            transactionId: detail.transactionId || transactionId,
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
                        },
                    };
                }
                // ---- the feed --------------------------------------------------------
                const clamp = clampWithNote(Number(args.top ?? 20), 1, 100, 'top');
                const skip = Math.max(Number(args.skip ?? 0) || 0, 0);
                const notes = [];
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
                            'this ADT profile does not expose /gw/errorlog. Analyze the OData failure from adt_dumps / ATC instead.');
                    }
                    throw error;
                }
                const hasMore = errors.length > clamp.value;
                if (hasMore) {
                    notes.push(showingUnknownTotal(clamp.value, 'top', `page with skip=${skip + clamp.value} or narrow by user / from / to`));
                    errors = errors.slice(0, clamp.value);
                }
                return {
                    count: errors.length,
                    note: notes.length ? notes.join('; ') : undefined,
                    errors: errors.map((e) => ({
                        type: e.type,
                        transactionId: e.transactionId,
                        shortText: e.shortText,
                        package: e.package,
                        applicationComponent: e.applicationComponent,
                        dateTime: e.dateTime,
                        user: e.user,
                        client: e.client,
                        requestKind: e.requestKind,
                    })),
                };
            },
        }),
    ];
}
//# sourceMappingURL=gatewayerrors.js.map