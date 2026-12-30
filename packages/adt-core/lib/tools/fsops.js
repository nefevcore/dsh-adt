/**
 * The four fs_ops tools — `adt_object_write` / `adt_object_read` /
 * `adt_object_edit` / `adt_object_delete` (docs/ddic-fsops-matrix-plan.md §1).
 *
 * Signature for all four: `(type, name, args)` — the AGENT NEVER PASSES
 * ENDPOINTS (no `objectUri` parameter by design; §2 principle 1). The
 * tools resolve `(type, name)` to an object reference through the same
 * resolve chain the owner tools use.
 *
 * SKELETON STATE (framework commit): the matrix (fsmatrix.ts) and the
 * registry (typeregistry.ts) are the skeleton; per-type engines are
 * filled in by the following commits. What runs TODAY:
 *
 *   - `adt_object_read` without `name` → the matrix card (this is a
 *     committed surface, not a placeholder).
 *   - every yes-cell that maps 1:1 onto an existing registered tool is
 *     ROUTED to it (the same no-second-implementation rule as adt_crud:
 *     the owner's full policy/OCC/lock/persistence chain applies; the
 *     answer names `via` + the owner's own output).
 *   - non-yes cells refuse with the matrix's own honest message (never
 *     a silent no-op, never a bare "no handler").
 *
 * Cells still waiting for their engine commit refuse with a
 * framework-pending message derived from the matrix — they cannot
 * silently degrade.
 */
import { defineTool } from '../tooldef.js';
import { fsCell, fsObjectTypes, fsUnsupportedMessage, renderFsMatrixCard, } from '../fsmatrix.js';
import { typeRegistryRow } from '../typeregistry.js';
import { DESTINATION_PARAM, destinationOf, optStr, sessionCwd, text } from './common.js';
import { renderStructure } from './structure.js';
/** Inline render caps for the read facade (the tool result itself is complete). */
const READ_RENDER_MAX_LINES = 400;
const READ_RENDER_MAX_CHARS = 24_000;
/**
 * Render a source read the way the caller expects to see it: the SOURCE.
 * The facade used to answer `adt_object_read PROG → 1234 source line(s)`,
 * which hid the payload it had just fetched (and made every read cost a
 * second, windowed call).
 */
function renderReadSource(value) {
    const source = String(value.source);
    const name = String(value.name ?? value.type ?? 'object');
    const lines = source.split('\n');
    const totalLines = typeof value.totalLines === 'number' ? value.totalLines : lines.length;
    let shown = lines.slice(0, READ_RENDER_MAX_LINES).join('\n');
    let truncated = lines.length > READ_RENDER_MAX_LINES;
    if (shown.length > READ_RENDER_MAX_CHARS) {
        shown = shown.slice(0, READ_RENDER_MAX_CHARS);
        truncated = true;
    }
    const header = `${name}${value.type ? ` (${String(value.type)})` : ''}` +
        `${typeof value.uri === 'string' ? ` — ${value.uri}` : ''}`;
    const body = ['```abap', shown, '```'];
    if (truncated) {
        body.push(`⚠ showing ${shown.split('\n').length} of ${totalLines} line(s) — ` +
            'read again with startLine/endLine for the rest');
    }
    if (typeof value.note === 'string' && value.note)
        body.push(`⚠ ${value.note}`);
    return [header, '', ...body].join('\n');
}
export function fsOpsTools(deps, tools) {
    const { registry } = deps;
    const owner = (name) => {
        const tool = tools.get(name);
        if (!tool) {
            throw new Error(`adt_object_*: the matrix routes to '${name}' but that tool is not registered — ` +
                'the fs matrix and the tool catalog drifted (see src/fsmatrix.ts / src/typeregistry.ts)');
        }
        return tool;
    };
    // -------------------------------------------------------------------------
    // Engine routing — yes-cells of the CURRENT phase, by `via`.
    // Engines not yet implemented throw frameworkPending (their cells stay
    // honest: the message says the framework landed but the engine did not).
    // -------------------------------------------------------------------------
    const frameworkPending = (verb, type, via) => {
        throw new Error(`adt_object_${verb}: ${type} (engine '${via}') is a matrix yes-cell whose engine commit has ` +
            'not landed yet — this call refuses instead of degrading. See docs/ddic-fsops-matrix-plan.md §5.');
    };
    /** Route a structured-read via the structure owner. */
    const readStructured = async (args, exec) => {
        const row = typeRegistryRow(optStr(args.type) ?? '');
        return (await owner('adt_read_structure').execute({ ...args, kind: row.structureKind }, exec));
    };
    const engines = {
        // read engines
        'read:structured': readStructured,
        'read:packageContent': async (args, exec) => owner('adt_package_content').execute({ ...args, packageName: optStr(args.name) ?? optStr(args.packageName) }, exec),
        'read:source': async (args, exec) => owner('adt_read_object').execute(args, exec),
        // read: program text elements (PROG/REPT) — the textelements owner
        // becomes an internal engine (docs/tool-consolidation-plan.md §4).
        'read:textelements': async (args, exec) => owner('adt_read_textelements').execute(args, exec),
        'read:metadata': frameworkPendingRouter('read:metadata'),
        // read: service binding document (SRVB; servicebinding.v2+xml)
        'read:binding': async (args, exec) => {
            const entry = await registry.require(destinationOf(args), sessionCwd(exec));
            const name = String(optStr(args.name) ?? '').toUpperCase();
            const doc = await entry.client.readSrvb(name, { signal: exec.signal });
            const lines = doc.xml.split('\n').length;
            return {
                uri: `/sap/bc/adt/businessservices/bindings/${name.toLowerCase()}`,
                name,
                type: 'SRVB/VB',
                source: doc.xml,
                startLine: 1,
                endLine: lines,
                totalLines: lines,
                published: doc.published,
                bindingCreated: doc.bindingCreated,
                allowedAction: doc.allowedAction,
            };
        },
        // edit: structured RMW patches (properties/fixedValues/labels/messages/
        // description) — the owner chain (policy/lock/transport) runs unchanged.
        'edit:structured': async (args, exec) => {
            const row = typeRegistryRow(optStr(args.type) ?? '');
            return (await owner('adt_write_structure').execute({ ...args, kind: row.structureKind }, exec));
        },
        // edit: full-source replace via the OCC write chain.
        'edit:source': async (args, exec) => owner('adt_write_object').execute(args, exec),
        // write = create-or-override. Placeholder/source create routes to the
        // create engine (TABL fields included); DEVC keeps its create face.
        'write:source': async (args, exec) => owner('adt_create_object').execute(args, exec),
        'write:structured': async (args, exec) => owner('adt_create_object').execute(args, exec),
        'write:fields': async (args, exec) => owner('adt_create_object').execute(args, exec),
        'write:none': frameworkPendingRouter('write:none'),
        // write:binding (SRVB) and the remaining surgery modes land with the
        // P2/P3 engine commits — their cells refuse with frameworkPending.
        // delete: the generic deletion service (independent of write/edit cells).
        'delete:delete': async (args, exec) => owner('adt_delete_object').execute(args, exec),
    };
    /** Placeholder router for engines whose commit has not landed. */
    function frameworkPendingRouter(label) {
        return () => {
            throw new Error(`adt_object_*: engine '${label}' has not landed yet — this call refuses instead of degrading. ` +
                'See docs/ddic-fsops-matrix-plan.md §5.');
        };
    }
    async function route(verb, args, exec) {
        const type = optStr(args.type);
        if (!type) {
            throw new Error(`adt_object_${verb}: \`type\` is required (${fsObjectTypes().join(', ')})`);
        }
        const name = optStr(args.name);
        if (!name) {
            throw new Error(`adt_object_${verb}: \`name\` is required (omit BOTH name and verb-specific args to get the matrix card via adt_object_read).`);
        }
        const row = typeRegistryRow(type);
        if (!row)
            throw new Error(fsUnsupportedMessage(verb, type));
        // The `part` parameter selects which FACE of the object read returns
        // (docs/tool-consolidation-plan.md §4): 'source' is the default and every
        // type supports it the same way; 'textelements' (PROG/REPT only) routes
        // to the textelements engine; 'meta' (D1) and 'outline' (D4) route
        // through the source-read engine, which serves those faces directly.
        const part = optStr(args.part) ?? 'source';
        const PARTS = ['source', 'textelements', 'meta', 'outline', 'boStructure', 'validation', 'dynpro'];
        if (!PARTS.includes(part)) {
            throw new Error(`adt_object_read: unknown part '${part}' (${PARTS.filter((p) => p !== 'source').join(', ')} or source)`);
        }
        if (part !== 'source' && verb !== 'read') {
            throw new Error(`adt_object_${verb}: part '${part}' is a read-only face (call adt_object_read with it)`);
        }
        const cell = fsCell(verb, row.type);
        const via = part === 'textelements'
            ? 'textelements'
            : part === 'meta' || part === 'outline' || part === 'boStructure' || part === 'validation' || part === 'dynpro'
                ? 'source'
                : cell.via;
        if (part === 'source' && cell.status !== 'yes')
            throw new Error(fsUnsupportedMessage(verb, row.type));
        // part 'textelements' bypasses the matrix cell (it is a PROG-only face);
        // 'meta'/'outline'/'boStructure'/'validation' are read-only faces available
        // for source-bearing types; their engine rejects what it cannot serve.
        const engine = engines[`${verb}:${via}`];
        if (!engine)
            frameworkPending(verb, row.type, via);
        const result = await engine(args, exec);
        return { ...result, verb, type: row.type };
    }
    /** Shared parameter block: the agent-facing reference (never endpoints). */
    const typeParam = {
        type: {
            type: 'string',
            description: `Object type short code: ${fsObjectTypes().join(', ')} (aliases like DOMA.FIXVALUES accepted).`,
        },
    };
    const nameParam = {
        name: { type: 'string', description: 'Object name, e.g. ZMY_DOMAIN / ZCL_DEMO / ZPACK_DEMO.' },
    };
    const transportParam = {
        transport: { type: 'string', description: 'Transport request number (write/edit/delete).' },
    };
    return [
        // ----------------------------------------------------------------- write
        defineTool({
            name: 'adt_object_write',
            access: 'write',
            description: 'Create (or, with override:true, overwrite) an ABAP object in one call: type + name + ' +
                'description/packageName + content (source | fields | properties/fixedValues/labels, by type). ' +
                'Empty content = placeholder. DDIC/CDS types activate in the same call by default. ' +
                'Endpoint resolution is the tool\'s job — you never pass URIs.',
            parameters: {
                ...typeParam,
                ...nameParam,
                description: { type: 'string', description: 'Short object description (required for new objects).' },
                packageName: { type: 'string', description: 'Target package for new objects ($TMP = local).' },
                ...transportParam,
                override: { type: 'boolean', description: 'false (default): exists → error suggesting override; true: locked overwrite (server-hash checked).' },
                activate: { type: 'boolean', description: 'Activate in the same call (DDIC/CDS default true; source types default false).' },
                source: { type: 'string', description: 'Source types: full source / DDL text (create + write + activate in one step).' },
                fields: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'TABL/STRU: field list → one-step DDL flow.' },
                properties: { type: 'object', additionalProperties: true, description: 'Structured types (DOMA/DTEL/TTYP): technical properties.' },
                fixedValues: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'DOMA: fixed values (full block).' },
                labels: { type: 'object', additionalProperties: true, description: 'DTEL: label patch.' },
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object', additionalProperties: true,
                    properties: {
                        verb: { type: 'string', required: true },
                        type: { type: 'string', required: true },
                        created: { type: 'boolean' },
                        overridden: { type: 'boolean' },
                        activated: { type: 'boolean' },
                        via: { type: 'string', description: 'The engine that executed (source | structured | fields | binding).' },
                    },
                },
                render: (_args, value) => text(`adt_object_write ${value.type} → ${value.created ? 'created' : value.overridden ? 'overridden' : 'written'}${value.activated ? ' + activated' : ''} (via ${value.via ?? 'owner'})`),
            },
            isConcurrencySafe: () => false,
            execute: async (args, exec) => route('write', args, exec),
        }),
        // ------------------------------------------------------------------ read
        defineTool({
            name: 'adt_object_read',
            access: 'read',
            description: 'Read an ABAP object: source types → source (with OCC snapshot), structured types ' +
                '(DOMA/DTEL/TTYP/MSAG) → typed JSON, DEVC → package content. `part:"textelements"` (PROG/REPT) ' +
                'returns the program\'s textpool rows (text symbols / selection texts / list headings). ' +
                'No `name` → the fs capability matrix card (what write/read/edit/delete work per type).',
            parameters: {
                ...typeParam,
                ...nameParam,
                part: {
                    type: 'string',
                    description: "Which face to read: 'source' (default — source/typed JSON/package content by type), 'textelements' (PROG/REPT: textpool rows I/S/H), 'meta' (object metadata attributes), 'outline' (declaration symbols with line numbers), 'boStructure' (BDEF: entities + enabled operations parsed from source), or 'validation' (BDEF: read-only validation dry-run of the saved source).",
                },
                version: { type: 'string', description: 'active | inactive | saved | latest.' },
                context: { type: 'boolean', description: 'CLAS/INTF (P2): dependency-contract prologue.' },
                method: { type: 'string', description: 'CLAS/INTF (P2): method-level read window.' },
                description: { type: 'string', description: "part:'validation': BDEF description for the dry-run (default: object metadata description)." },
                packageName: { type: 'string', description: "part:'validation': BDEF package for the dry-run (default: object package or $TMP)." },
                targetName: { type: 'string', description: "part:'validation': validate the saved source under a NEW name (pre-create dry-run; defaults to the object name, which answers 'already exists' for an existing BDEF)." },
                screen: { type: 'string', description: "part:'dynpro': classic Dynpro screen number (e.g. 0100). Reads via the whitelisted RFC FM Z_ADT_DYNPRO_READ on a bridge destination." },
                raw: { type: 'boolean', description: 'Structured types: include the raw wire XML.' },
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object', additionalProperties: true,
                    properties: {
                        matrixCard: { type: 'string', description: 'Present on the no-name status card.' },
                        verb: { type: 'string' },
                        type: { type: 'string' },
                        via: { type: 'string' },
                        program: { type: 'string', description: 'textelements part: the main program name.' },
                        elements: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'textelements part: textpool rows {id, key, entry, length?}.' },
                        counts: { type: 'object', additionalProperties: true, description: 'textelements part: symbols/selections/headings tallies.' },
                    },
                },
                render: (_args, value) => {
                    if (value.matrixCard)
                        return text(value.matrixCard);
                    if (value.verb === 'read' && value.elements !== undefined) {
                        const counts = value.counts;
                        const lines = [
                            `text elements of ${String(value.program ?? value.type)}: ${counts?.symbols ?? 0} symbol(s), ${counts?.selections ?? 0} selection(s), ${counts?.headings ?? 0} heading(s)`,
                            ...value.elements.map((e) => `- [${e.id}] ${e.key} = ${e.entry}${e.length ? ` (max ${e.length})` : ''}`),
                        ];
                        if (value.note)
                            lines.push(`Note: ${String(value.note)}`);
                        return text(lines.join('\n'));
                    }
                    if (value.meta !== undefined && typeof value.meta === 'object') {
                        const meta = value.meta;
                        return text(Object.entries(meta)
                            .map(([k, v]) => `${k}: ${String(v)}`)
                            .join('\n') || 'no metadata attributes returned');
                    }
                    if (Array.isArray(value.outline)) {
                        const outline = value.outline;
                        return text(outline.length === 0
                            ? 'outline: no declarations found'
                            : outline.map((o) => `${'  '.repeat(o.level)}${o.kind} ${o.name} (line ${o.line})`).join('\n'));
                    }
                    if (Array.isArray(value.boStructure)) {
                        const bo = value.boStructure;
                        return text(bo.length === 0
                            ? 'boStructure: no define behavior blocks found'
                            : bo.map((e) => `- ${e.entity}${e.alias ? ` alias ${e.alias}` : ''}: ${e.operations.join(', ') || '(no standard operations)'}`).join('\n'));
                    }
                    if (value.dynpro !== undefined && typeof value.dynpro === 'object') {
                        const dp = value.dynpro;
                        const lines = [
                            `Dynpro ${value.name} screen ${dp.screen}: ${dp.found ? 'found' : 'NOT FOUND'}${dp.description ? ` — ${dp.description}` : ''} (${dp.type ?? '?'} ${dp.columns ?? 0}x${dp.lines ?? 0})`,
                            ...(dp.fields ?? []).map((f) => `- field ${f.name} @${f.line},${f.column}`),
                            ...(dp.flow ?? []).map((l) => `  ${l}`),
                            ...((dp.messages ?? []).length ? [`messages: ${JSON.stringify(dp.messages)}`] : []),
                        ];
                        return text(lines.join('\n'));
                    }
                    if (value.validation !== undefined && typeof value.validation === 'object') {
                        const v = value.validation;
                        return text(`BDEF validation: ${v.ok ? 'OK' : 'FAILED'}${v.severity ? ` (${v.severity})` : ''}` +
                            (v.shortText ? `\n${v.shortText}` : '') +
                            (v.longText ? `\n${v.longText}` : ''));
                    }
                    const summary = typeof value.source === 'string'
                        ? `${value.source.split('\n').length} source line(s)`
                        : 'ok';
                    // Structured DDIC metadata (DOMA/DTEL/MSAG/TTYP) used to render as
                    // a bare "ok (via owner)" — the caller got NO properties/labels.
                    if (value.kind !== undefined && (value.properties !== undefined || value.messages !== undefined)) {
                        return text(renderStructure(value).join('\n'));
                    }
                    // Source types: show the source instead of a line count.
                    if (typeof value.source === 'string') {
                        return text(renderReadSource(value));
                    }
                    return text(`adt_object_read ${value.type ?? ''} → ${summary} (via ${value.via ?? 'owner'})`);
                },
            },
            isConcurrencySafe: () => true,
            execute: async (args, exec) => {
                // The matrix card: no name (and no verb-specific content args).
                if (optStr(args.name) === undefined) {
                    return { matrixCard: renderFsMatrixCard() };
                }
                return route('read', args, exec);
            },
        }),
        // ------------------------------------------------------------------ edit
        defineTool({
            name: 'adt_object_edit',
            access: 'write',
            description: 'Modify an EXISTING object (read-then-patch): source types take full new source ' +
                '(or block/method surgery — P2) and require a prior adt_object_read snapshot (OCC); ' +
                'structured types take explicit field patches (properties/fixedValues/labels/messages/description).',
            parameters: {
                ...typeParam,
                ...nameParam,
                source: { type: 'string', description: 'Source types: the full new source (OCC-checked against your read snapshot).' },
                sourceFile: { type: 'string', description: 'Local file with the new source (same OCC chain).' },
                mode: { type: 'string', description: "'replace' (default) | 'block' | 'method' (P2 surgery modes)." },
                properties: { type: 'object', additionalProperties: true, description: 'Structured types: property patch.' },
                fixedValues: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'DOMA: fixed values (full block replacement; [] clears).' },
                labels: { type: 'object', additionalProperties: true, description: 'DTEL: label patch.' },
                messages: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'MSAG: full message list.' },
                description: { type: 'string', description: 'Description patch (any type).' },
                packageName: {
                    type: 'string',
                    description: 'Policy hint only: the package of the EXISTING object, used when the backend cannot report it ' +
                        '(search unavailable). Never changes the object\'s package.',
                },
                ...transportParam,
                activate: { type: 'boolean', description: 'DDIC types: activate after the patch (default true).' },
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object', additionalProperties: true,
                    properties: {
                        verb: { type: 'string', required: true },
                        type: { type: 'string', required: true },
                        via: { type: 'string' },
                    },
                },
                render: (_args, value) => text(`adt_object_edit ${value.type} → patched (via ${value.via ?? 'owner'})`),
            },
            isConcurrencySafe: () => false,
            execute: async (args, exec) => {
                const argsRecord = args;
                // A `part` on a non-read verb can only ever be a mistake — refuse it
                // BEFORE the patch-field validation so the caller sees the real cause
                // (docs/tool-consolidation-plan.md §4: textelements is a read face).
                if (optStr(argsRecord.part) && optStr(argsRecord.part) !== 'source') {
                    throw new Error(`adt_object_edit: part '${optStr(argsRecord.part)}' is a read-only face (call adt_object_read with it)`);
                }
                const hasPatch = optStr(argsRecord.source) !== undefined || optStr(argsRecord.sourceFile) !== undefined ||
                    argsRecord.properties !== undefined || argsRecord.fixedValues !== undefined ||
                    argsRecord.labels !== undefined || argsRecord.messages !== undefined ||
                    optStr(argsRecord.description) !== undefined;
                if (!hasPatch) {
                    throw new Error('adt_object_edit: nothing to patch — pass `source`/`sourceFile` (source types) or the ' +
                        'structured patch fields (properties/fixedValues/labels/messages/description).');
                }
                return route('edit', argsRecord, exec);
            },
        }),
        // ------------------------------------------------------------- delete
        defineTool({
            name: 'adt_object_delete',
            access: 'write',
            description: 'Delete an ABAP object (irreversible). The delete verb is independent of the write/edit ' +
                'cells: a GUI-only type may still be deletable — the matrix says per row.',
            parameters: {
                ...typeParam,
                ...nameParam,
                ...transportParam,
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object', additionalProperties: true,
                    properties: {
                        verb: { type: 'string', required: true },
                        type: { type: 'string', required: true },
                        deleted: { type: 'boolean' },
                    },
                },
                render: (_args, value) => text(`adt_object_delete ${value.type} → ${value.deleted === true ? 'deleted' : 'done'}`),
            },
            isConcurrencySafe: () => false,
            execute: async (args, exec) => route('delete', args, exec),
        }),
    ];
}
//# sourceMappingURL=fsops.js.map