/**
 * adt_quickfix — the ADT quickfix service, two steps in ONE tool
 * (docs/tool-consolidation-plan.md §5 style): no `proposalUri` = EVALUATE
 * which quickfixes the backend offers at a source position; with
 * `proposalUri` = APPLY, returning text-replacement deltas plus the already
 * patched source (the service never writes — saving stays with
 * adt_edit_object / adt_write_object, so the whole write policy chain
 * remains the only path to the system).
 */
import { defineTool } from '../tooldef.js';
import { sessionCwd, DESTINATION_PARAM, destinationOf, isAdtServiceUnavailable, OBJECT_REF_PARAMS, optStr, resolveToolObject, text, } from './common.js';
/** Apply quickfix deltas (line/col ranges, 1-based, inclusive) to a source. */
export function applyQuickfixDeltas(source, deltas) {
    const lineStarts = [0];
    for (let i = 0; i < source.length; i++) {
        if (source[i] === '\n')
            lineStarts.push(i + 1);
    }
    const offset = (line, column) => {
        const base = lineStarts[line - 1] ?? 0;
        return base + Math.max(column - 1, 0);
    };
    const deltasWithRange = deltas.map((d) => {
        if (!d.start)
            return { delta: d, range: undefined };
        const ps = d.start.split(',').map(Number);
        const pe = (d.end ?? d.start).split(',').map(Number);
        if (!Number.isInteger(ps[0]) || !Number.isInteger(pe[0]) || ps[0] < 1 || pe[0] < ps[0] || pe[0] > lineStarts.length) {
            return { delta: d, range: undefined };
        }
        return { delta: d, range: { start: offset(ps[0], ps[1] ?? 1), end: offset(pe[0], pe[1] ?? 1), content: d.content } };
    });
    const ranges = deltasWithRange
        .filter((x) => x.range !== undefined)
        .map((x) => x.range)
        // Apply bottom-up so earlier ranges keep their coordinates.
        .sort((a, b) => b.start - a.start);
    const skipped = deltasWithRange
        .filter((x) => x.range === undefined && x.delta.start)
        .map((x) => `range ${x.delta.start}-${x.delta.end} outside the source`);
    let result = source;
    let applied = 0;
    for (const range of ranges) {
        if (range.start > range.end) {
            skipped.push(`range ${range.start}..${range.end} outside the source`);
            continue;
        }
        result = result.slice(0, range.start) + range.content.replace(/\r/g, '') + result.slice(range.end);
        applied++;
    }
    return { source: result, applied, skipped };
}
export function quickfixTools(deps) {
    const { registry } = deps;
    return [
        defineTool({
            name: 'adt_quickfix',
            access: 'read',
            description: 'Evaluate and apply ADT quickfixes at a source position — the automatic-fix engine behind ATC/syntax findings. ' +
                'STEP 1 (evaluate): pass object + `line`/`column` (1-based, the finding position from adt_check / adt_atc_runs) — ' +
                'returns the quickfix proposals the backend offers there (label + description + proposal uri). STEP 2 (apply): pass the chosen ' +
                '`proposalUri` back — returns text-replacement deltas AND the already-patched source. The quickfix service NEVER writes to the ' +
                'system: persist the patched source with adt_edit_object / adt_write_object (their policy/lock chains stay the only write path). ' +
                'Deltas whose ranges fall outside the source are reported as skipped.',
            parameters: {
                ...OBJECT_REF_PARAMS,
                ...DESTINATION_PARAM,
                proposalUri: {
                    type: 'string',
                    description: 'APPLY step: the proposal uri returned by the evaluate step. Omit to evaluate.',
                },
                userContent: {
                    type: 'string',
                    description: 'APPLY step: the proposal\'s userContent echo (from the evaluate step) — pass it through verbatim.',
                },
                line: { type: 'integer', description: 'Evaluate/apply: 1-based source line of the finding position.', required: true },
                column: { type: 'integer', description: 'Evaluate/apply: 1-based source column of the finding position (default 1).' },
            },
            output: {
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        objectUri: { type: 'string', required: true },
                        position: { type: 'string', required: true },
                        proposals: {
                            type: 'array',
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    uri: { type: 'string', required: true },
                                    name: { type: 'string' },
                                    description: { type: 'string' },
                                },
                            },
                        },
                        deltas: {
                            type: 'array',
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    uri: { type: 'string' },
                                    start: { type: 'string' },
                                    end: { type: 'string' },
                                    content: { type: 'string', required: true },
                                },
                            },
                        },
                        patchedSource: { type: 'string' },
                        applied: { type: 'integer' },
                        skipped: { type: 'array', items: { type: 'string' } },
                        note: { type: 'string' },
                    },
                },
                render: (_args, value) => {
                    const lines = [`${value.objectUri} @ ${value.position}`];
                    if (value.proposals !== undefined) {
                        lines.push(`quickfix proposals: ${value.proposals.length}`);
                        for (const p of value.proposals) {
                            lines.push(`- ${p.name ?? 'fix'}${p.description ? ` — ${p.description}` : ''}`);
                            lines.push(`  proposalUri: ${p.uri}`);
                        }
                        if (value.proposals.length === 0)
                            lines.push('(the backend offers no quickfix at this position)');
                        return text(lines.join('\n'));
                    }
                    lines.push(`deltas applied: ${value.applied ?? 0}${value.skipped?.length ? `, skipped: ${value.skipped.length}` : ''}`);
                    for (const s of value.skipped ?? [])
                        lines.push(`  skipped: ${s}`);
                    if (value.note)
                        lines.push(`Note: ${value.note}`);
                    if (value.patchedSource !== undefined) {
                        lines.push('', 'patched source (save via adt_edit_object / adt_write_object):', '');
                        lines.push(value.patchedSource);
                    }
                    return text(lines.join('\n'));
                },
            },
            isConcurrencySafe: () => true,
            execute: async (args, exec) => {
                const entry = await registry.require(destinationOf(args), sessionCwd(exec));
                const ref = await resolveToolObject(entry.client, args, exec.signal);
                const line = Number(args.line);
                const column = Math.max(Number(args.column ?? 1) || 1, 1);
                if (!Number.isInteger(line) || line < 1)
                    throw new Error('adt_quickfix: line must be a positive integer');
                const position = `${line},${column}`;
                const source = (await entry.client.readSource(ref.uri, { signal: exec.signal })).source;
                const proposalUri = optStr(args.proposalUri)?.trim();
                try {
                    if (!proposalUri) {
                        const proposals = await entry.client.evaluateQuickfixes(ref.uri, line, column, source, { signal: exec.signal });
                        return {
                            objectUri: ref.uri,
                            position,
                            proposals: proposals.map((p) => ({ uri: p.uri, name: p.name, description: p.description })),
                        };
                    }
                    const deltas = await entry.client.applyQuickfix({ uri: proposalUri, userContent: optStr(args.userContent) }, ref.uri, line, column, source, { signal: exec.signal });
                    const patched = applyQuickfixDeltas(source, deltas);
                    return {
                        objectUri: ref.uri,
                        position,
                        deltas: deltas.map((d) => ({ uri: d.uri, start: d.start, end: d.end, content: d.content })),
                        patchedSource: patched.source,
                        applied: patched.applied,
                        skipped: patched.skipped.length ? patched.skipped : undefined,
                        note: patched.applied === 0 && deltas.length > 0
                            ? 'the backend returned deltas but none matched the source ranges — inspect the deltas manually'
                            : undefined,
                    };
                }
                catch (error) {
                    if (isAdtServiceUnavailable(error)) {
                        throw new Error(`The quickfix service is not available on destination '${entry.config.name}' (HTTP ${error.status}) — ` +
                            'this ADT profile does not expose /quickfixes. Fix the finding manually via adt_edit_object.');
                    }
                    throw error;
                }
            },
        }),
    ];
}
//# sourceMappingURL=quickfix.js.map