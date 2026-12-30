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
import { DESTINATION_PARAM, assertExplicitTransport, assertObjectEditable, destinationOf, optStr, resolveToolObject, sessionCwd, text } from './common.js';
import { renderStructure } from './structure.js';
/** Normalize a screen number to 4 digits (0100); refuse anything non-numeric. */
function normalizeScreen(value) {
    const raw = (value ?? '').trim();
    if (!/^\d{1,4}$/.test(raw)) {
        throw new Error("screen must be a 1-4 digit classic Dynpro screen number (e.g. 0100)");
    }
    return raw.padStart(4, '0');
}
/**
 * Convert dynpro field specs to the wrapper FM's pipe rows
 * (`line|column|name|type|length|text|pushFcode`). Accepts either the pipe string
 * itself or `{line, column, name, type, length, text, pushFcode}` objects.
 */
export function dynproFieldLines(input) {
    if (!Array.isArray(input))
        return [];
    return input.map((f) => {
        if (typeof f === 'string')
            return f;
        const o = (f ?? {});
        const str = (k) => (o[k] === undefined || o[k] === null ? '' : String(o[k]));
        return [str('line'), str('column'), str('name'), str('type') || 'TEXT', str('length'), str('text'), str('pushFcode')].join('|');
    });
}
/** Flatten BAPIRET2 message rows into readable one-liners. */
function rfcMessages(value) {
    if (!Array.isArray(value))
        return [];
    return value
        .map((m) => {
        const type = String(m.TYPE ?? m.type ?? '').trim();
        const num = String(m.NUMBER ?? m.number ?? '').trim();
        const msg = String(m.MESSAGE ?? m.message ?? '').trim();
        return [type, num && !/^0+$/.test(num) ? num : '', msg].filter(Boolean).join(' ').trim();
    })
        .filter(Boolean);
}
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
    /**
     * part:'elementInfo' position form (D6, merged from adt_element_info — C1):
     * element type / properties at a 1-based line+column of the object source
     * (or the caller-supplied `source`). The engine is read-only, zero policy.
     */
    async function readElementInfo(args, exec) {
        const signal = exec.signal;
        const entry = await registry.require(destinationOf(args), sessionCwd(exec));
        const line = Number(args.line);
        const column = Number(args.column);
        if (!Number.isInteger(line) || line < 1 || !Number.isInteger(column) || column < 1) {
            throw new Error("adt_object_read: part 'elementInfo' position form needs integer `line` and `column` (1-based), or pass `fullName`");
        }
        const ref = await resolveToolObject(entry.client, args, signal);
        const source = optStr(args.source) ?? (await entry.client.readSource(ref.uri, { signal })).source;
        const info = await entry.client.getElementInfoAt(ref.uri, line, column, source, { signal });
        return {
            mode: 'position',
            name: info.name,
            elementType: info.type,
            properties: info.properties,
            empty: Object.keys(info.properties).length === 0 && !info.name,
        };
    }
    /** part:'elementInfo' full-name form (D6): dictionary full name, e.g. SFLIGHT.CARRID. */
    async function readElementInfoByFullName(args, exec) {
        const signal = exec.signal;
        const entry = await registry.require(destinationOf(args), sessionCwd(exec));
        const fullName = optStr(args.fullName);
        const info = await entry.client.getElementInfoByFullName(fullName, { signal });
        return {
            mode: 'fullName',
            name: info.name,
            elementType: info.type,
            properties: info.properties,
            empty: Object.keys(info.properties).length === 0 && !info.name,
        };
    }
    /**
     * part:'elementInfo' CDS DDL path form (F3): GET /ddic/ddl/elementinfo with a
     * qualified `<entity-or-source>.<field>` path (e.g. I_SALESORDERITEM.SalesOrder,
     * ZADT_LHC_ROOT.Id, zadt_lhc_tab.id) or `$node.<field>` (rewritten to
     * DDDDL_HIERARCHY.<field>). Optional CDS flags ride in `ddlFlags`.
     */
    async function readDdlElementInfo(args, exec) {
        const signal = exec.signal;
        const entry = await registry.require(destinationOf(args), sessionCwd(exec));
        const ddlPath = optStr(args.ddlPath);
        const rawFlags = (args.ddlFlags ?? {});
        const flags = {
            ...(rawFlags.getFullTypeFieldInformation === true ? { getFullTypeFieldInformation: true } : {}),
            ...(rawFlags.getLabelTextsOfDataElementForFields === true ? { getLabelTextsOfDataElementForFields: true } : {}),
            ...(rawFlags.getTargetForAssociation === true ? { getTargetForAssociation: true } : {}),
            ...(rawFlags.getSecondaryObjects === true ? { getSecondaryObjects: true } : {}),
            ...(rawFlags.getExtensionViews === true ? { getExtensionViews: true } : {}),
        };
        const info = await entry.client.ddlElementInfo(ddlPath, flags, { signal });
        return {
            mode: 'ddlPath',
            path: ddlPath,
            ...(info.uri ? { elementUri: info.uri } : {}),
            name: info.name,
            elementType: info.type,
            properties: info.properties,
            ...(info.documentation ? { documentation: info.documentation } : {}),
            empty: Object.keys(info.properties).length === 0 && !info.name,
        };
    }
    /**
     * part:'formatted' (I7, merged from adt_format — C2): the SAP server pretty
     * printer as a READ face — returns formatted text only, never writes. Reads
     * the object's ACTIVE source when type+name is given, or formats the caller's
     * `source` text directly. Zero policy gate (unlike write/edit).
     */
    async function readFormatted(args, exec) {
        const signal = exec.signal;
        const entry = await registry.require(destinationOf(args), sessionCwd(exec));
        let input;
        let via;
        let name;
        const sourceArg = typeof args.source === 'string' ? args.source : undefined;
        if (sourceArg !== undefined) {
            input = sourceArg;
            via = 'source';
        }
        else {
            const ref = await resolveToolObject(entry.client, args, signal);
            input = (await entry.client.readSource(ref.uri, { version: 'active', signal })).source;
            via = 'object';
            name = ref.name;
        }
        const formatted = await entry.client.prettifySource(input, { signal });
        const countLines = (s) => (s.endsWith('\n') ? s.split('\n').length - 1 : s.split('\n').length);
        return {
            via,
            name,
            changed: formatted !== input,
            inputLines: countLines(input),
            outputLines: countLines(formatted),
            source: formatted,
        };
    }
    const engines = {
        // read: element information face (D6, C1 — merged from adt_element_info)
        'read:elementInfo': readElementInfo,
        // read: server pretty printer face (I7, C2 — merged from adt_format)
        'read:formatted': readFormatted,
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
        // classic Dynpro screen faces over the RFC toolkit (bridge destination,
        // whitelisted wrapper FMs in $TMP group ZADT_RFC_TOOLS — docs/tool-reference.md §14).
        'write:dynpro': writeDynpro,
        'delete:dynpro': deleteDynpro,
        // SRVB service binding (F13): create the binding document + activate it.
        'write:binding': writeBinding,
    };
    /**
     * write on SRVB — create the service binding document (needs
     * `serviceDefinition` + `bindingType` ODATA V2/V4) and activate it in the
     * same call: the OData publish/unpublish jobs refuse an inactive binding.
     */
    async function writeBinding(args, exec) {
        const signal = exec.signal;
        const row = typeRegistryRow((optStr(args.type) ?? '').toUpperCase());
        if (!row || row.type !== 'SRVB') {
            throw new Error('adt_object_write: the binding engine is implemented for SRVB only');
        }
        const name = (optStr(args.name) ?? '').toUpperCase();
        const description = optStr(args.description) ?? name;
        const packageName = (optStr(args.packageName) ?? '$TMP').toUpperCase();
        const serviceDefinition = (optStr(args.serviceDefinition) ?? '').toUpperCase();
        if (!serviceDefinition) {
            throw new Error("adt_object_write: SRVB needs `serviceDefinition` (the SRVD name to bind, e.g. ZMY_SERVICE)");
        }
        const bt = (optStr(args.bindingType) ?? '').toUpperCase().replace(/[\s_-]+/g, '');
        const bindingType = bt === 'ODATAV2' || bt === 'V2' ? 'ODATA_V2'
            : bt === 'ODATAV4' || bt === 'V4' ? 'ODATA_V4'
                : undefined;
        if (!bindingType) {
            throw new Error("adt_object_write: SRVB `bindingType` must be ODATA V2 or ODATA V4 (the binding kinds this engine has verified)");
        }
        const entry = await registry.require(destinationOf(args), sessionCwd(exec));
        entry.policy.assertEditAllowed(packageName, 'adt_object_write (SRVB)');
        const transport = optStr(args.transport);
        assertExplicitTransport(entry.policy, transport, 'adt_object_write (SRVB)', name);
        const created = await entry.client.createSrvb({
            name,
            description,
            packageName,
            transport,
            serviceDefinition,
            bindingType,
            serviceVersion: optStr(args.serviceVersion),
        }, { signal });
        if (created.transport && created.transport !== transport) {
            entry.policy.assertTransportUsage(created.transport, `adt_object_write (SRVB ${name})`);
        }
        // A created binding is INACTIVE — activate it so the publish job accepts it.
        const activation = await entry.client.activate([{ uri: created.uri, type: 'SRVB/SVB', name, category: 'SRVB' }], { transport, signal });
        const issues = activation.items
            .filter((i) => i.status !== 'SUCCESS' && i.status !== 'OK')
            .map((i) => i.message)
            .filter((m) => Boolean(m));
        return {
            uri: created.uri,
            name,
            created: true,
            activated: activation.success,
            via: 'binding',
            bindingType,
            serviceDefinition,
            ...(issues.length ? { messages: issues } : {}),
            ...(activation.success
                ? {}
                : { note: 'binding created but activation did not succeed — activate it with adt_activate before publish' }),
        };
    }
    /**
     * part:'dynpro' write — create or (with override:true) replace one classic
     * screen on an existing PROG via Z_ADT_DYNPRO_WRITE (RPY_DYNPRO_INSERT).
     * The program's package goes through the same fail-closed edit policy as
     * every other write; the screen is read back with Z_ADT_DYNPRO_READ.
     */
    async function writeDynpro(args, exec) {
        const signal = exec.signal;
        const row = typeRegistryRow((optStr(args.type) ?? '').toUpperCase());
        if (!row || row.type !== 'PROG') {
            throw new Error("adt_object_write: part 'dynpro' is implemented for PROG only");
        }
        const name = (optStr(args.name) ?? '').toUpperCase();
        const screen = normalizeScreen(optStr(args.screen));
        const spec = (args.dynpro && typeof args.dynpro === 'object' ? args.dynpro : {});
        const entry = await registry.require(destinationOf(args), sessionCwd(exec));
        const ref = await resolveToolObject(entry.client, { type: row.adtType, name }, signal, {
            strict: true,
            toolName: 'adt_object_write (dynpro)',
        });
        await assertObjectEditable(entry, ref, {
            toolName: 'adt_object_write (dynpro)',
            packageHint: optStr(args.packageName),
            signal,
        });
        const override = args.override === true || args.override === 'true';
        const raw = await registry.callRfcFm(entry.config.name, 'Z_ADT_DYNPRO_WRITE', {
            IV_PROGRAM: name,
            IV_SCREEN: screen,
            IV_DESCRIPTION: optStr(spec.description) ?? optStr(args.description) ?? '',
            IV_TYPE: optStr(spec.type) ?? 'N',
            IV_NEXTSCREEN: optStr(spec.nextScreen) ?? '',
            IV_LINES: Number(spec.lines) || 0,
            IV_COLUMNS: Number(spec.columns) || 0,
            IV_OVERWRITE: override ? 'X' : '',
            IT_FIELDS: dynproFieldLines(spec.fields),
            IT_FLOW: Array.isArray(spec.flow) ? spec.flow.map((l) => String(l)) : [],
        }, sessionCwd(exec));
        const messages = rfcMessages(raw.EV_MESSAGES ?? raw.ET_MESSAGES);
        if (String(raw.EV_WRITTEN ?? '') !== 'X') {
            throw new Error(`adt_object_write: dynpro ${name}/${screen} was not written${messages.length ? `: ${messages.join('; ')}` : ''}`);
        }
        const back = await registry.callRfcFm(entry.config.name, 'Z_ADT_DYNPRO_READ', { IV_PROGRAM: name, IV_SCREEN: screen }, sessionCwd(exec));
        return {
            name,
            screen,
            created: !override,
            overridden: override,
            activated: true,
            via: 'dynpro',
            dynpro: {
                screen,
                found: String(back.EV_FOUND ?? '') === 'X',
                description: back.EV_DESCRIPTION === undefined ? '' : String(back.EV_DESCRIPTION),
                type: back.EV_TYPE === undefined ? '' : String(back.EV_TYPE),
                nextScreen: back.EV_NEXTSCREEN === undefined ? '' : String(back.EV_NEXTSCREEN),
                lines: Number(back.EV_LINES) || 0,
                columns: Number(back.EV_COLUMNS) || 0,
                fieldCount: Array.isArray(back.ET_FIELDS) ? back.ET_FIELDS.length : 0,
                flowLines: Array.isArray(back.ET_FLOW) ? back.ET_FLOW.length : 0,
            },
            messages,
        };
    }
    /** part:'dynpro' delete — remove one classic screen via Z_ADT_DYNPRO_DELETE (RS_SCRP_DELETE). */
    async function deleteDynpro(args, exec) {
        const signal = exec.signal;
        const row = typeRegistryRow((optStr(args.type) ?? '').toUpperCase());
        if (!row || row.type !== 'PROG') {
            throw new Error("adt_object_delete: part 'dynpro' is implemented for PROG only");
        }
        const name = (optStr(args.name) ?? '').toUpperCase();
        const screen = normalizeScreen(optStr(args.screen));
        const entry = await registry.require(destinationOf(args), sessionCwd(exec));
        const ref = await resolveToolObject(entry.client, { type: row.adtType, name }, signal, {
            strict: true,
            toolName: 'adt_object_delete (dynpro)',
        });
        await assertObjectEditable(entry, ref, {
            toolName: 'adt_object_delete (dynpro)',
            packageHint: optStr(args.packageName),
            signal,
        });
        const raw = await registry.callRfcFm(entry.config.name, 'Z_ADT_DYNPRO_DELETE', { IV_PROGRAM: name, IV_SCREEN: screen }, sessionCwd(exec));
        const messages = rfcMessages(raw.EV_MESSAGES ?? raw.ET_MESSAGES);
        if (String(raw.EV_DELETED ?? '') !== 'X') {
            throw new Error(`adt_object_delete: dynpro ${name}/${screen} was not deleted${messages.length ? `: ${messages.join('; ')}` : ''}`);
        }
        return { name, screen, deleted: true, via: 'dynpro', dynpro: { screen, deleted: true }, messages };
    }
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
        const PARTS = ['source', 'textelements', 'meta', 'outline', 'boStructure', 'validation', 'dynpro', 'cua', 'dependencies', 'elementInfo', 'formatted'];
        if (!PARTS.includes(part)) {
            throw new Error(`adt_object_read: unknown part '${part}' (${PARTS.filter((p) => p !== 'source').join(', ')} or source)`);
        }
        // 'dynpro' is the one classic-GUI face that is writable (adt_object_write /
        // adt_object_delete over the RFC toolkit); every other part is read-only.
        const dynproWriteFace = part === 'dynpro' && (verb === 'write' || verb === 'delete');
        if (part !== 'source' && !dynproWriteFace && verb !== 'read') {
            if (part === 'dynpro' && verb === 'edit') {
                throw new Error("adt_object_edit: part 'dynpro' is not an edit face — use adt_object_write with part:'dynpro' and override:true to replace a screen");
            }
            throw new Error(`adt_object_${verb}: part '${part}' is a read-only face (call adt_object_read with it)`);
        }
        const cell = fsCell(verb, row.type);
        const via = part === 'textelements'
            ? 'textelements'
            : part === 'elementInfo'
                ? 'elementInfo'
                : part === 'formatted'
                    ? 'formatted'
                    : dynproWriteFace
                        ? 'dynpro'
                        : part === 'meta' || part === 'outline' || part === 'boStructure' || part === 'validation' || part === 'dynpro' || part === 'cua' || part === 'dependencies'
                            ? 'source'
                            : cell.via;
        if (part === 'source' && cell.status !== 'yes')
            throw new Error(fsUnsupportedMessage(verb, row.type));
        // part 'textelements' bypasses the matrix cell (it is a PROG-only face);
        // 'meta'/'outline'/'boStructure'/'validation'/'dynpro'/'cua' are the
        // read faces of source-bearing types, and 'dynpro' write/delete go to the
        // RFC toolkit engine — each engine rejects what it cannot serve.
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
                part: {
                    type: 'string',
                    description: "Write face: 'source' (default — create/overwrite the object itself) or 'dynpro' (PROG only: create/replace one classic Dynpro screen over the RFC toolkit; needs a bridge destination with the ZADT_RFC_TOOLS FM installed).",
                },
                description: { type: 'string', description: 'Short object description (required for new objects).' },
                packageName: { type: 'string', description: 'Target package for new objects ($TMP = local).' },
                ...transportParam,
                override: { type: 'boolean', description: 'false (default): exists → error suggesting override; true: locked overwrite (server-hash checked).' },
                screen: { type: 'string', description: "part:'dynpro': classic Dynpro screen number (e.g. 0100)." },
                behaviorDefinition: {
                    type: 'string',
                    description: "CLAS only (F10): create a RAP behavior-pool class for this BDEF — class:category=\"behaviorPool\" + " +
                        'class:rootEntityRef (BDEF/BDO); the backend generates `CLASS … FOR BEHAVIOR OF <BDEF>` (no lhc_* generation).',
                },
                bindingType: { type: 'string', description: "SRVB: binding kind — ODATA V2 or ODATA V4 (default none: required for SRVB)." },
                serviceDefinition: { type: 'string', description: 'SRVB: the active SRVD (service definition) name to bind.' },
                serviceVersion: { type: 'string', description: "SRVB: service version (default 0001)." },
                dynpro: {
                    type: 'object',
                    additionalProperties: true,
                    description: "part:'dynpro': the screen spec — { description?, type? ('N' normal | 'S' subscreen), nextScreen?, lines?, columns?, fields?: ('line|column|name|type|length|text|pushFcode' string or {line,column,name,type,length,text,pushFcode})[], flow?: string[] }. Field type: TEXT, TEMPLATE, PUSH, PUSH_TMPL, CHECK, RADIO, INFOBUTTON, FRAME, FRAME_TMPL (OKCODE rows are skipped — the painter writes its own).",
                },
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
                    description: "Which face to read: 'source' (default — source/typed JSON/package content by type), 'textelements' (PROG/REPT: textpool rows I/S/H), 'meta' (object metadata attributes), 'outline' (declaration symbols with line numbers), 'boStructure' (BDEF: entities + enabled operations parsed from source), 'validation' (BDEF: read-only validation dry-run of the saved source), 'dynpro' (PROG + screen: classic Dynpro screen over the RFC toolkit), 'cua' (PROG: classic GUI statuses/titles/functions/menus over the RFC toolkit), 'elementInfo' (element information / F2 hover: type, length, data element, visibility and signature properties at a source position — `type`+`name`+`line`+`column` (+`source`), or by `fullName` like SFLIGHT.CARRID), 'formatted' (server pretty printer — format `source` text, or `type`+`name` to format the object's ACTIVE source; read-only, returns the formatted text), or 'dependencies' (DDLS: CDS dependency graph).",
                },
                line: { type: 'integer', description: "part:'elementInfo': position form — 1-based line number." },
                column: { type: 'integer', description: "part:'elementInfo': position form — 1-based column." },
                fullName: {
                    type: 'string',
                    description: "part:'elementInfo': dictionary full name, e.g. SFLIGHT.CARRID (full-name form; no name needed).",
                },
                ddlPath: {
                    type: 'string',
                    description: "part:'elementInfo' CDS DDL path form (F3): a qualified `<entity-or-source>.<field>` path, e.g. " +
                        'I_SALESORDERITEM.SalesOrder, ZADT_LHC_ROOT.Id or zadt_lhc_tab.id — GET /ddic/ddl/elementinfo, no source ' +
                        'position needed; returns the field elementInfo (key flag, data type/length, data element, labels, …). ' +
                        'A `$node.<field>` path addresses the CDS hierarchy node pseudo entity (rewritten to DDDDL_HIERARCHY.<field>).',
                },
                ddlFlags: {
                    type: 'object',
                    additionalProperties: true,
                    description: "part:'elementInfo' ddlPath form: optional CDS element-info flags (booleans, only `true` ones are sent) — " +
                        'getFullTypeFieldInformation (adds ddicBaseTable/ddicBaseTableField), getLabelTextsOfDataElementForFields, ' +
                        'getTargetForAssociation, getSecondaryObjects, getExtensionViews.',
                },
                source: {
                    type: 'string',
                    description: "part:'elementInfo': position form — source text to analyze instead of the active server source. " +
                        "part:'formatted': text to format (instead of type+name's ACTIVE source).",
                },
                version: { type: 'string', description: 'active | inactive | saved | latest.' },
                context: { type: 'boolean', description: 'CLAS/INTF (P2): dependency-contract prologue.' },
                method: { type: 'string', description: 'CLAS/INTF (P2): method-level read window.' },
                description: { type: 'string', description: "part:'validation': BDEF description for the dry-run (default: object metadata description)." },
                packageName: { type: 'string', description: "part:'validation': BDEF package for the dry-run (default: object package or $TMP)." },
                targetName: { type: 'string', description: "part:'validation': validate the saved source under a NEW name (pre-create dry-run; defaults to the object name, which answers 'already exists' for an existing BDEF)." },
                screen: { type: 'string', description: "part:'dynpro': classic Dynpro screen number (e.g. 0100). Reads via the whitelisted RFC FM Z_ADT_DYNPRO_READ on a bridge destination." },
                addMetrics: { type: 'boolean', description: "part:'dependencies': ask the CDS dependency analyzer for metrics (addMetrics=true)." },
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
                        mode: { type: 'string', description: "elementInfo part: 'position' | 'fullName' | 'ddlPath'." },
                        path: { type: 'string', description: "elementInfo part: ddlPath form — the qualified CDS DDL path that was queried." },
                        elementUri: { type: 'string', description: 'elementInfo part: ddlPath form — the backend element URI (source/main#… anchor).' },
                        documentation: { type: 'string', description: 'elementInfo part: ddlPath form — shorttext documentation when the backend returns one.' },
                        name: { type: 'string', description: 'elementInfo part: element name.' },
                        elementType: { type: 'string', description: 'elementInfo part: element type (e.g. VAR, DTF, CLAS/OOP).' },
                        properties: { type: 'object', additionalProperties: true, description: 'elementInfo part: type/length/data element/visibility/signature properties.' },
                        empty: { type: 'boolean', description: 'elementInfo part: true when the position/full name/path describes nothing (a verdict, not a failure).' },
                        changed: { type: 'boolean', description: 'formatted part: true when the formatted output differs from the input.' },
                        inputLines: { type: 'integer', description: 'formatted part: line count of the input.' },
                        outputLines: { type: 'integer', description: 'formatted part: line count of the formatted output.' },
                        source: { type: 'string', description: "formatted part: the formatted text (NOT the original object source) — part:'formatted' returns the pretty-printed result here." },
                        note: { type: 'string' },
                    },
                },
                render: (_args, value) => {
                    if (value.matrixCard)
                        return text(value.matrixCard);
                    if (value.mode === 'position' || value.mode === 'fullName' || value.mode === 'ddlPath') {
                        if (value.empty) {
                            return text(`${value.mode}: empty element info (nothing to describe at this position/name` +
                                (value.path ? ` — path ${String(value.path)}` : '') +
                                ')');
                        }
                        const lines = [
                            `${value.name ?? 'element'}${value.elementType ? ` (${value.elementType})` : ''} [${value.mode}${value.path ? `: ${String(value.path)}` : ''}]`,
                            ...(value.documentation ? [`  — ${String(value.documentation)}`] : []),
                            ...Object.entries((value.properties ?? {})).map(([k, v]) => `  ${k}: ${String(v)}`),
                        ];
                        return text(lines.join('\n'));
                    }
                    if (value.changed !== undefined && value.outputLines !== undefined) {
                        return text(`pretty-printed ${value.via}${value.name ? ` ${value.name}` : ''}: ${value.inputLines} → ${value.outputLines} line(s), ` +
                            `${value.changed ? 'changed' : 'unchanged'}\n\`\`\`abap\n${String(value.source ?? '')}\n\`\`\``);
                    }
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
                    if (value.dependencies !== undefined && typeof value.dependencies === 'object') {
                        const g = value.dependencies;
                        const lines = [
                            `CDS dependencies of ${String(value.name)}${g.root ? ` (root ${g.root})` : ''}: ${g.nodes?.length ?? 0} node(s), ${g.directCount ?? 0} direct`,
                            ...(g.nodes ?? []).map((n) => `${'  '.repeat(n.depth)}- ${n.name} [${n.type}]${n.relation ? ` (${n.relation})` : ''}`),
                        ];
                        return text(lines.join('\n'));
                    }
                    if (value.cua !== undefined && typeof value.cua === 'object') {
                        const cua = value.cua;
                        const lines = [
                            `CUA of ${String(value.name)}: ${cua.found ? 'found' : 'NOT FOUND'}${cua.masterLanguage ? ` (master language ${cua.masterLanguage})` : ''}`,
                            ...(cua.statuses ?? []).map((s) => `- status ${s.code}${s.modal ? ` [${s.modal}]` : ''}`),
                            ...(cua.titles ?? []).map((t) => `- title ${t.code}: ${t.text}`),
                            ...(cua.functions ?? []).map((f) => `- function ${f.code}${f.funText ? `: ${f.funText}` : ''}`),
                            ...(cua.menus ?? []).map((m) => `- menu ${m.code}${m.text ? `: ${m.text}` : ''}`),
                            ...((cua.messages ?? []).length ? [`messages: ${JSON.stringify(cua.messages)}`] : []),
                        ];
                        return text(lines.join('\n'));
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
                const part = optStr(args.part) ?? 'source';
                const fullName = optStr(args.fullName);
                const ddlPath = optStr(args.ddlPath);
                // formatted with inline source does not need an object name (and
                // `source` takes precedence over type+name, like the former adt_format).
                if (part === 'formatted' && typeof args.source === 'string') {
                    const result = await readFormatted(args, exec);
                    return { ...result, verb: 'read' };
                }
                // CDS DDL path form (F3): no object name needed — the path is qualified
                // (<entity-or-source>.<field>).
                if (part === 'elementInfo' && ddlPath) {
                    const result = await readDdlElementInfo(args, exec);
                    return { ...result, verb: 'read' };
                }
                // The matrix card: no name (and no read-part content args).
                if (optStr(args.name) === undefined) {
                    if (part === 'elementInfo') {
                        if (fullName) {
                            const result = await readElementInfoByFullName(args, exec);
                            return { ...result, verb: 'read' };
                        }
                        throw new Error("adt_object_read: part 'elementInfo' needs `fullName` (full-name form) or `type` + `name` + `line` + `column` (position form), or `ddlPath` (CDS DDL path form)");
                    }
                    if (part === 'formatted') {
                        throw new Error("adt_object_read: part 'formatted' needs `source` (text to format) or `type` + `name` (format the object's ACTIVE source)");
                    }
                    return { matrixCard: renderFsMatrixCard() };
                }
                // fullName takes precedence for the elementInfo part (no position form).
                if (part === 'elementInfo' && fullName) {
                    const result = await readElementInfoByFullName(args, exec);
                    return { ...result, verb: 'read' };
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
                    if (optStr(argsRecord.part) === 'dynpro') {
                        throw new Error("adt_object_edit: part 'dynpro' is not an edit face — use adt_object_write with part:'dynpro' and override:true to replace a screen");
                    }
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
                part: {
                    type: 'string',
                    description: "Delete face: 'source' (default — delete the object itself) or 'dynpro' (PROG only: delete one classic Dynpro screen over the RFC toolkit; pass screen).",
                },
                screen: { type: 'string', description: "part:'dynpro': classic Dynpro screen number (e.g. 0100)." },
                packageName: { type: 'string', description: "Policy hint (part:'dynpro'): the program's package when the backend cannot report it." },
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
                render: (_args, value) => text(`adt_object_delete ${value.type} → ${value.deleted === true ? 'deleted' : 'done'}${value.via ? ` (via ${String(value.via)})` : ''}`),
            },
            isConcurrencySafe: () => false,
            execute: async (args, exec) => route('delete', args, exec),
        }),
    ];
}
//# sourceMappingURL=fsops.js.map