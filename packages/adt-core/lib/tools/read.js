/**
 * adt_read_object — read an object's source and metadata. `startLine` /
 * `endLine` (1-based, inclusive) window the source so huge objects can be
 * read in slices; the response always carries `totalLines` for paging.
 * Full reads (no window) up to a size cap replay as a line-numbered read
 * card; windowed reads render inline.
 *
 * By default the FULL source is also kept as a LOCAL SNAPSHOT
 * (`.adt-snapshots/<destination>/…`, sandbox-aware) with the server content
 * hash in a sidecar — the base of the conflict-checked edit/push flow
 * (adt_edit_object matches against this snapshot; adt_push_object uploads a
 * locally edited copy after verifying the server still matches).
 */
import { defineTool } from '../tooldef.js';
import { sessionCwd, DESTINATION_PARAM, OBJECT_REF_PARAMS, destinationOf, isAdtServiceUnavailable, resolveToolObject, text } from './common.js';
import { typeLabel } from '../resolve.js';
import { hashSource, saveSnapshot } from '../snapshots.js';
import { findMethodBlocks } from '../abap.js';
import { buildContextPrologue, CONTEXT_DEPS_MAX, CONTEXT_DEPS_MIN, DEFAULT_CONTEXT_DEPS } from '../contextprologue.js';
/** Upper bound for read-card metadata lines; larger sources fall back to the
 * generic card instead of persisting a second copy of a huge source. */
const READ_META_MAX_LINES = 2000;
/** Types whose content is structured XML metadata, not source text —
 *  adt_read_structure owns them (mirrors its AdtStructureKind set). */
const STRUCTURED_KINDS = new Set(['MSAG', 'DOMA', 'DTEL', 'TTYP']);
/**
 * Local source outline (D4 fallback): declaration statements with 1-based
 * line numbers. Handles chained `DATA:`/`TYPES:` lists (one symbol per item)
 * and inline `DATA(lv_x)` declarations; `BEGIN OF`/`END OF` components are
 * skipped (the structure itself is the symbol).
 */
export function outlineOf(source) {
    const out = [];
    const lines = source.split('\n');
    let skipEnd = -1;
    let chainContinue = false;
    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        if (/^\s*[*]/.test(raw))
            continue;
        const code = raw.replace(/".*$/, '').trim();
        if (!code)
            continue;
        const line = i + 1;
        if (skipEnd >= 0) {
            if (/^\s*END OF\s+/i.test(code))
                skipEnd = -1;
            continue;
        }
        if (/^\s*BEGIN OF\s+/i.test(code)) {
            skipEnd = line;
            continue;
        }
        // Continuation line of a chained `DATA:`/`TYPES:` list (previous line
        // ended with a comma).
        if (chainContinue) {
            const m = /^([A-Za-z0-9_\/]+)\b/.exec(code);
            if (m && !/^(ENDCLASS|ENDMETHOD|METHOD|DATA|TYPES|CLASS)/i.test(m[1])) {
                out.push({ name: m[1], kind: 'CHAIN', line, level: 0 });
            }
            chainContinue = code.endsWith(',');
            continue;
        }
        const single = /^\s*(CLASS|INTERFACE|METHOD|FORM|FUNCTION|MODULE|CLASS-METHODS|METHODS|CLASS-DATA|CONSTANTS|TYPES|DATA)\s+([A-Za-z0-9_\/]+)/i.exec(code);
        if (single) {
            const kw = single[1].toUpperCase();
            const name = single[2];
            if (kw === 'CLASS' && /^\s*CLASS\s+\S+\s+IMPLEMENTATION/i.test(code))
                continue;
            out.push({ name, kind: kw, line, level: kw === 'METHOD' || kw === 'FORM' ? 1 : 0 });
            continue;
        }
        const chained = /^\s*(CLASS-METHODS|METHODS|CLASS-DATA|CONSTANTS|TYPES|DATA)\s*:\s*(.+)$/i.exec(code);
        if (chained) {
            const kw = chained[1].toUpperCase();
            const bodyChain = chained[2];
            for (const seg of bodyChain.split(',')) {
                const begin = /^\s*BEGIN OF\s+([A-Za-z0-9_\/]+)/i.exec(seg);
                if (begin) {
                    out.push({ name: begin[1], kind: kw, line, level: 0 });
                    skipEnd = line;
                    break;
                }
                const m = /^\s*([A-Za-z0-9_\/]+)/.exec(seg);
                if (!m)
                    continue;
                out.push({ name: m[1], kind: kw, line, level: 0 });
            }
            if (skipEnd < 0)
                chainContinue = bodyChain.endsWith(',');
            continue;
        }
        const inline = /^\s*(DATA|FIELD-SYMBOLS)\s*\(\s*([A-Za-z0-9_\/]+)\s*\)/i.exec(code);
        if (inline)
            out.push({ name: inline[2], kind: inline[1].toUpperCase(), line, level: 0 });
    }
    return out;
}
/**
 * Parse the pipe-delimited rows the Z_ADT_CUA_READ wrapper FM returns
 * (RS_CUA_INTERNAL_FETCH) into structured CUA objects.
 */
export function parseCuaTables(raw) {
    const rows = (v) => (Array.isArray(v) ? v.map(String) : []);
    const statuses = rows(raw.ET_STATUS).map((line) => {
        const [code, modal, buttonCode, actCode, pfkCode, ctxCode] = line.split('|');
        return {
            code: code ?? '',
            modal: modal ?? '',
            buttonCode: buttonCode ?? '',
            actCode: actCode ?? '',
            pfkCode: pfkCode ?? '',
            ctxCode: ctxCode ?? '',
        };
    });
    const titles = rows(raw.ET_TITLES).map((line) => {
        const [code, text] = line.split('|');
        return { code: code ?? '', text: text ?? '' };
    });
    const functions = rows(raw.ET_FUNCTIONS).map((line) => {
        const [code, type, textNo, iconId, funText, infoText, iconText] = line.split('|');
        return {
            code: code ?? '',
            type: type ?? '',
            textNo: textNo ?? '',
            iconId: iconId ?? '',
            funText: funText ?? '',
            infoText: infoText ?? '',
            iconText: iconText ?? '',
        };
    });
    const menus = rows(raw.ET_MENUS).map((line) => {
        const [code, text, textType] = line.split('|');
        return { code: code ?? '', text: text ?? '', textType: textType ?? '' };
    });
    const messages = Array.isArray(raw.ET_MESSAGES)
        ? raw.ET_MESSAGES.map((m) => String(m.MESSAGE ?? m.message ?? '')).filter(Boolean)
        : [];
    return { statuses, titles, functions, menus, messages };
}
/**
 * Parse the elementInfo-tree XML the dependency graph endpoint returns
 * (`/ddic/ddl/dependencies/graphdata`, SQLDependencyModel v3): a nested
 * `elementInfo` tree where each node carries adtcore:name/type/uri plus an
 * `abapsource:properties` block (TYPE, RELATION, ENTITY_NAME, NODE_NAME,
 * DB_EXISTS, AC_STATE, HAS_DCL).
 */
export function parseCdsDependencies(xml) {
    const nodes = [];
    const tagRe = /<((?:[\w.-]+:)?)elementInfo\b([^>]*?)(\/?)>|<\/(?:[\w.-]+:)?elementInfo>/g;
    let depth = 0;
    let m;
    while ((m = tagRe.exec(xml))) {
        const isClose = m[0].startsWith('</');
        if (isClose) {
            depth = Math.max(0, depth - 1);
            continue;
        }
        const attrs = m[2] ?? '';
        const selfClosed = m[3] === '/';
        const nodeDepth = depth;
        if (!selfClosed)
            depth++;
        const rest = xml.slice(tagRe.lastIndex);
        const propsMatch = /^\s*<(?:[\w.-]+:)?properties\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?properties>/.exec(rest);
        const properties = {};
        if (propsMatch?.[1]) {
            const entryRe = /<(?:[\w.-]+:)?entry\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w.-]+:)?entry>)/g;
            let em;
            while ((em = entryRe.exec(propsMatch[1]))) {
                const key = /\bkey="([^"]*)"/.exec(em[1] ?? '')?.[1];
                if (key === undefined)
                    continue;
                const value = (em[2] ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
                properties[key] = value;
            }
        }
        const attrOf = (local) => {
            const r = new RegExp('(?:[\\w.-]+:)?' + local + '="([^"]*)"').exec(attrs);
            return r?.[1] ?? '';
        };
        nodes.push({
            name: attrOf('name'),
            type: attrOf('type'),
            uri: attrOf('uri'),
            relation: properties['RELATION'] ?? '',
            entityName: properties['ENTITY_NAME'] ?? '',
            nodeName: properties['NODE_NAME'] ?? '',
            dbExists: properties['DB_EXISTS'] ?? '',
            acState: properties['AC_STATE'] ?? '',
            hasDcl: properties['HAS_DCL'] ?? '',
            depth: nodeDepth,
            properties,
        });
    }
    const root = nodes.find((n) => n.depth === 0 && n.relation === '')?.name ?? nodes[0]?.name;
    const directCount = nodes.filter((n) => n.depth === 1).length;
    return { nodes, directCount, root };
}
/**
 * Local BO structure of a BDEF source (F9 fallback/implementation):
 * `define behavior for <Entity> [alias <Alias>]` blocks and their enabled
 * standard operations (create/update/delete/read/lock/authorization).
 */
export function boStructureOf(source) {
    const out = [];
    const lines = source.split('\n');
    for (let i = 0; i < lines.length; i++) {
        const code = lines[i].replace(/".*$/, '').trim();
        const head = /^define\s+behavior\s+for\s+([A-Za-z0-9_\/]+)(?:\s+alias\s+([A-Za-z0-9_]+))?/i.exec(code);
        if (!head)
            continue;
        const entity = { entity: head[1], alias: head[2], operations: [] };
        const opsText = [];
        let j = i;
        let depth = 0;
        let started = false;
        while (j < lines.length) {
            const lineCode = lines[j].replace(/".*$/, '');
            opsText.push(lineCode);
            const opens = (lineCode.match(/\{/g) ?? []).length;
            const closes = (lineCode.match(/\}/g) ?? []).length;
            if (opens > 0)
                started = true;
            depth += opens - closes;
            if (started && depth <= 0)
                break;
            j++;
        }
        const body = opsText.join(' ').replace(/^[^{]*\{/, '').replace(/\}.*$/, '');
        const seen = new Set();
        for (const m of body.matchAll(/\b(create|update|delete|read|lock|authorization)\b/gi)) {
            const op = m[1].toLowerCase();
            if (!seen.has(op)) {
                seen.add(op);
                entity.operations.push(op);
            }
        }
        out.push(entity);
        i = j;
    }
    return out;
}
function readPresentationMeta(value) {
    const source = value.source ?? '';
    const rawLines = source.split('\n');
    if (rawLines.length > READ_META_MAX_LINES)
        return null;
    // A trailing newline yields one phantom empty line — do not number it.
    const count = source.endsWith('\n') ? rawLines.length - 1 : rawLines.length;
    const shortType = value.type.split('/')[0]?.toLowerCase() ?? 'object';
    return {
        path: `${value.name.toLowerCase()}.${shortType}.abap`,
        offset: 1,
        lines: rawLines.slice(0, count).map((l, i) => ({ number: i + 1, text: l })),
        totalLines: count,
        lang: 'abap',
    };
}
export function readTools(deps, ctx) {
    const { registry } = deps;
    const readObject = defineTool({
        name: 'adt_read_object',
        access: 'read',
        description: 'Read the source code and metadata of an ABAP development object — classes (CLAS), interfaces (INTF), ' +
            'programs and includes (PROG), function groups (FUGR), CDS views (DDLS), tables/structures (TABL/STRU). ' +
            'Structured metadata objects (MSAG/DOMA/DTEL/TTYP) are refused with a pointer to adt_read_structure; ' +
            'packages (DEVC) point at adt_package_content. Pass `objectUri` (from search results) or `name` + optional `type`. ' +
            'Optionally window the source with `startLine`/`endLine` (1-based, inclusive) — the response always ' +
            'carries `totalLines` so large objects can be read in slices. ' +
            'By default the full source is also kept as a local snapshot (see `localCopy` in the output): ' +
            'adt_edit_object matches against that snapshot and refuses with [CONFLICT] when the server copy changed ' +
            'since this read; adt_push_object uploads a locally edited copy after the same verification.',
        parameters: {
            ...OBJECT_REF_PARAMS,
            startLine: {
                type: 'integer',
                description: 'First source line to return (1-based, inclusive). Default 1.',
            },
            endLine: {
                type: 'integer',
                description: 'Last source line to return (inclusive). Default: last line (totalLines).',
            },
            snapshot: {
                type: 'boolean',
                description: 'Keep/refresh a local snapshot of the FULL source for conflict-checked editing (default true). ' +
                    'The snapshot is what adt_edit_object matches against; disable only to save disk.',
            },
            method: {
                type: 'string',
                description: 'Method-level read (classes only): return just this METHOD … ENDMETHOD. block instead of the whole ' +
                    'source — the response still carries totalLines/startLine/endLine of the FULL source, so the block ' +
                    'addresses the same line numbers you would see in a full read. Cheaper than reading a 1000-line class ' +
                    'when you need one 30-line method. Not found → error listing closest method names; defined in several ' +
                    'local classes → error listing each occurrence (use startLine/endLine then).',
            },
            context: {
                type: 'boolean',
                description: 'Append a DEPENDENCY-CONTRACT PROLOGUE (default false): the public-section contracts of the classes/' +
                    'interfaces this source uses (superclass and interfaces first, then signature types, collaborators, ' +
                    'exceptions) — one read then carries source + what you need to understand it. Unresolved dependencies ' +
                    'are listed visibly rather than dropped. Incompatible huge-object reads still cap `source` as usual.',
            },
            contextDeps: {
                type: 'integer',
                description: `Contracts to resolve into the prologue (default ${DEFAULT_CONTEXT_DEPS}, clamped ${CONTEXT_DEPS_MIN}–${CONTEXT_DEPS_MAX}).`,
            },
            part: {
                type: 'string',
                description: "Read face: 'source' (default), 'meta' (object metadata attributes), 'outline' (local symbol table with line numbers), 'dependencies' (DDLS: CDS dependency graph), or the classic GUI faces 'dynpro' (PROG + screen, needs a bridge destination) / 'cua' (PROG GUI statuses/titles/functions/menus, needs a bridge destination).",
            },
            addMetrics: { type: 'boolean', description: "part:'dependencies' — ask the dependency analyzer for metrics (addMetrics=true)." },
            version: {
                type: 'string',
                description: "Source version: 'active', 'inactive', 'saved'/'latest' (current source), or a historical version id from adt_object_versions.",
            },
            description: { type: 'string', description: "part:'validation' — BDEF description for the validation dry-run (defaults to the object's metadata description)." },
            packageName: { type: 'string', description: "part:'validation' — BDEF package (defaults to the object's package or $TMP)." },
            targetName: { type: 'string', description: "part:'validation' — validate the saved source under a NEW name (pre-create dry-run); defaults to the object's own name (an existing name answers 'already exists')." },
            screen: { type: 'string', description: "part:'dynpro' — classic Dynpro screen number (e.g. 0100); requires a bridge destination with the ZADT_RFC_TOOLS FM installed." },
            // part:'cua' has no extra parameter — the object's name is the program.
            ...DESTINATION_PARAM,
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    uri: { type: 'string', required: true },
                    name: { type: 'string', required: true },
                    type: { type: 'string', required: true },
                    source: { type: 'string', required: true },
                    description: { type: 'string' },
                    properties: {
                        type: 'object',
                        additionalProperties: true,
                    },
                    startLine: { type: 'integer', required: true },
                    endLine: { type: 'integer', required: true },
                    totalLines: { type: 'integer', required: true },
                    localCopy: {
                        type: 'string',
                        description: 'Workspace path of the local snapshot (full source, not the windowed slice).',
                    },
                    snapshotHash: {
                        type: 'string',
                        description: 'Content hash of the server source at read time — the conflict-check base.',
                    },
                    method: {
                        type: 'string',
                        description: 'Present when the read was method-level: the method name that selected the window.',
                    },
                    contextPrologue: {
                        type: 'string',
                        description: 'Dependency-contract prologue (context: true): ABAP-comment block listing resolved contracts, ' +
                            'unresolved dependencies (visible, with reasons) and called function modules.',
                    },
                    note: { type: 'string', description: 'Present when the returned source was truncated at the char cap.' },
                    meta: { type: 'object', additionalProperties: true, description: "part:'meta' — object metadata attributes (name/type/description/responsible/package/timestamps)." },
                    outline: {
                        type: 'array',
                        description: "part:'outline' — declaration symbols with 1-based line numbers.",
                        items: {
                            type: 'object', additionalProperties: false,
                            properties: {
                                name: { type: 'string', required: true },
                                kind: { type: 'string', required: true },
                                line: { type: 'integer', required: true },
                                level: { type: 'integer', required: true },
                            },
                        },
                    },
                    versionLabel: { type: 'string', description: 'The source version that was read when `version` selected one.' },
                    boStructure: {
                        type: 'array',
                        description: "part:'boStructure' — RAP behavior-definition entities and enabled standard operations.",
                        items: {
                            type: 'object', additionalProperties: false,
                            properties: {
                                entity: { type: 'string', required: true },
                                alias: { type: 'string' },
                                operations: { type: 'array', required: true, items: { type: 'string' } },
                            },
                        },
                    },
                    validation: {
                        type: 'object',
                        description: "part:'validation' — BDEF validation dry-run result.",
                        additionalProperties: true,
                    },
                    dynpro: {
                        type: 'object',
                        description: "part:'dynpro' — classic Dynpro screen read over the RFC toolkit.",
                        additionalProperties: true,
                    },
                    cua: {
                        type: 'object',
                        description: "part:'cua' — classic GUI statuses/titles/functions/menus (CUA) read over the RFC toolkit.",
                        additionalProperties: true,
                    },
                    dependencies: {
                        type: 'object',
                        description: "part:'dependencies' — CDS dependency graph (DDLS): { nodes[{name,type,uri,relation,depth,...}], directCount, root }.",
                        additionalProperties: true,
                    },
                },
            },
            render: (_args, value) => {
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
                        `CUA of ${String(value.name)}: ${cua.found ? 'found' : 'NOT FOUND'}` +
                            `${cua.masterLanguage ? ` (master language ${cua.masterLanguage})` : ''}`,
                        ...(cua.statuses ?? []).map((s) => `- status ${s.code}${s.modal ? ` [${s.modal}]` : ''}`),
                        ...(cua.titles ?? []).map((t) => `- title ${t.code}: ${t.text}`),
                        ...(cua.functions ?? []).map((f) => `- function ${f.code}${f.funText ? `: ${f.funText}` : ''}`),
                        ...((cua.messages ?? []).length ? [`messages: ${JSON.stringify(cua.messages)}`] : []),
                    ];
                    return text(lines.join('\n'));
                }
                const windowed = value.startLine > 1 || value.endLine < value.totalLines;
                const header = `${value.name} (${typeLabel(value.type)}) — ${value.uri}` +
                    (value.method ? ` [method ${value.method} · lines ${value.startLine}..${value.endLine} of ${value.totalLines}]` : windowed ? ` [lines ${value.startLine}..${value.endLine} of ${value.totalLines}]` : '');
                return text([
                    header,
                    value.description ? `Description: ${value.description}` : '',
                    '',
                    value.contextPrologue ? '```abap\n' + value.contextPrologue + '\n```\n' : '',
                    '```abap',
                    value.source,
                    '```',
                    value.note ? `⚠ ${value.note}` : '',
                ]
                    .filter((l) => l !== '')
                    .join('\n'));
            },
            presentationMeta: (_args, value) => 
            // Only full reads replay as a read card; windowed slices (and
            // method-level reads, which are windows by definition) render inline.
            !value.method && value.startLine <= 1 && value.endLine >= value.totalLines
                ? readPresentationMeta(value)
                : null,
        },
        presentResult: (_args, result) => {
            const meta = result.meta;
            if (!meta || !Array.isArray(meta.lines))
                return undefined; // replay of an old/absent shape
            return {
                card: 'read',
                title: meta.path,
                path: meta.path,
                offset: meta.offset,
                lines: meta.lines,
                totalLines: meta.totalLines,
                lang: meta.lang,
            };
        },
        isConcurrencySafe: () => true,
        execute: async (args, exec) => {
            const entry = await registry.require(destinationOf(args), sessionCwd(exec));
            const ref = await resolveToolObject(entry.client, args, exec.signal);
            // Routing guard — the symmetric half of adt_read_structure's own guard
            // (which rejects source objects with a pointer here): these types have
            // no plain /source/main on real backends (and only placeholder text on
            // the mock), so reading them "as source" is never what the caller
            // wanted. Refuse with the right destination instead of junk-or-404.
            const category = ref.type.split('/')[0]?.toUpperCase() ?? '';
            if (STRUCTURED_KINDS.has(category)) {
                throw new Error(`adt_read_object: ${ref.name} is a ${category} — its content is structured metadata, not source text. ` +
                    `Use adt_read_structure (name: ${ref.name}, kind: ${category}) instead.`);
            }
            if (category === 'DEVC') {
                throw new Error(`adt_read_object: ${ref.name} is a package — list its objects with adt_package_content (packageName: ${ref.name}).`);
            }
            // ---- part faces (D1 metadata / D4 outline) ---------------------------
            const part = typeof args.part === 'string' && args.part ? args.part : 'source';
            if (part === 'meta') {
                const meta = await entry.client.getObjectMetadata(ref.uri, {
                    type: ref.type,
                    signal: exec.signal,
                });
                return {
                    uri: ref.uri,
                    name: ref.name,
                    type: ref.type,
                    source: '',
                    startLine: 1,
                    endLine: 0,
                    totalLines: 0,
                    meta,
                };
            }
            if (part === 'outline') {
                const outlineSource = (await entry.client.readSource(ref.uri, { signal: exec.signal })).source;
                const outline = outlineOf(outlineSource);
                return {
                    uri: ref.uri,
                    name: ref.name,
                    type: ref.type,
                    source: '',
                    startLine: 1,
                    endLine: 0,
                    totalLines: outlineSource.endsWith('\n')
                        ? outlineSource.split('\n').length - 1
                        : outlineSource.split('\n').length,
                    outline,
                };
            }
            if (part === 'dynpro') {
                const screenArg = typeof args.screen === 'string'
                    ? args.screen.trim()
                    : '';
                if (!screenArg)
                    throw new Error("adt_read_object: part 'dynpro' requires `screen` (e.g. 0100)");
                const raw = await registry.callRfcFm(entry.config.name, 'Z_ADT_DYNPRO_READ', { IV_PROGRAM: ref.name.toUpperCase(), IV_SCREEN: screenArg }, sessionCwd(exec));
                const fieldRows = Array.isArray(raw.ET_FIELDS) ? raw.ET_FIELDS : [];
                const fields = fieldRows.map((line) => {
                    const [row, col, fname, length, flg1, flg2, flg3] = String(line).split('|');
                    return {
                        line: Number(row) || 0,
                        column: Number(col) || 0,
                        name: fname ?? '',
                        length: length ?? '',
                        flg1: flg1 ?? '',
                        flg2: flg2 ?? '',
                        flg3: flg3 ?? '',
                    };
                });
                const messages = Array.isArray(raw.ET_MESSAGES)
                    ? raw.ET_MESSAGES.map((m) => String(m.MESSAGE ?? m.message ?? ''))
                    : [];
                return {
                    uri: ref.uri,
                    name: ref.name,
                    type: ref.type,
                    source: '',
                    startLine: 1,
                    endLine: 0,
                    totalLines: Number(raw.EV_LINES) || 0,
                    dynpro: {
                        screen: screenArg,
                        found: String(raw.EV_FOUND ?? '') === 'X',
                        description: raw.EV_DESCRIPTION === undefined ? '' : String(raw.EV_DESCRIPTION),
                        type: raw.EV_TYPE === undefined ? '' : String(raw.EV_TYPE),
                        nextScreen: raw.EV_NEXTSCREEN === undefined ? '' : String(raw.EV_NEXTSCREEN),
                        lines: Number(raw.EV_LINES) || 0,
                        columns: Number(raw.EV_COLUMNS) || 0,
                        fields,
                        flow: Array.isArray(raw.ET_FLOW) ? raw.ET_FLOW.map(String) : [],
                        messages,
                    },
                };
            }
            if (part === 'cua') {
                const raw = await registry.callRfcFm(entry.config.name, 'Z_ADT_CUA_READ', { IV_PROGRAM: ref.name.toUpperCase() }, sessionCwd(exec));
                const parsedCua = parseCuaTables(raw);
                return {
                    uri: ref.uri,
                    name: ref.name,
                    type: ref.type,
                    source: '',
                    startLine: 1,
                    endLine: 0,
                    totalLines: 0,
                    cua: {
                        found: String(raw.EV_FOUND ?? '') === 'X',
                        masterLanguage: raw.EV_MASTER_LANGUAGE === undefined ? '' : String(raw.EV_MASTER_LANGUAGE),
                        ...parsedCua,
                    },
                };
            }
            if (part === 'dependencies') {
                if (category !== 'DDLS') {
                    throw new Error(`adt_read_object: part 'dependencies' is implemented for DDLS only (got ${category || ref.type})`);
                }
                const xml = await entry.client.cdsDependencies(ref.name, {
                    addMetrics: args.addMetrics === true,
                    signal: exec.signal,
                });
                const graph = parseCdsDependencies(xml);
                return {
                    uri: ref.uri,
                    name: ref.name,
                    type: ref.type,
                    source: '',
                    startLine: 1,
                    endLine: 0,
                    totalLines: 0,
                    dependencies: graph,
                };
            }
            if (part === 'boStructure') {
                const bdefSource = (await entry.client.readSource(ref.uri, { signal: exec.signal })).source;
                const boStructure = boStructureOf(bdefSource);
                return {
                    uri: ref.uri,
                    name: ref.name,
                    type: ref.type,
                    source: '',
                    startLine: 1,
                    endLine: 0,
                    totalLines: bdefSource.endsWith('\n') ? bdefSource.split('\n').length - 1 : bdefSource.split('\n').length,
                    boStructure,
                };
            }
            if (part === 'validation') {
                if (category !== 'BDEF') {
                    throw new Error(`adt_read_object: part 'validation' is implemented for BDEF only (got ${category || ref.type})`);
                }
                const bdefSource = (await entry.client.readSource(ref.uri, { signal: exec.signal })).source;
                let meta = {};
                try {
                    meta = await entry.client.getObjectMetadata(ref.uri, { type: ref.type, signal: exec.signal });
                }
                catch {
                    // metadata is only a description/package fallback; validation can still use the args
                }
                const descArg = args.description;
                const pkgArg = args.packageName;
                const targetArg = args.targetName;
                const validation = await entry.client.validateBdef({
                    name: (typeof targetArg === 'string' && targetArg) || ref.name,
                    description: (typeof descArg === 'string' && descArg) || meta['description'] || ref.name,
                    packageName: (typeof pkgArg === 'string' && pkgArg) || meta['package'] || '$TMP',
                    source: bdefSource,
                    signal: exec.signal,
                });
                return {
                    uri: ref.uri,
                    name: ref.name,
                    type: ref.type,
                    source: '',
                    startLine: 1,
                    endLine: 0,
                    totalLines: bdefSource.endsWith('\n') ? bdefSource.split('\n').length - 1 : bdefSource.split('\n').length,
                    validation,
                };
            }
            if (part !== 'source') {
                throw new Error(`adt_read_object: unknown part '${part}' (source, meta, outline, boStructure, validation, dynpro, cua, dependencies or textelements)`);
            }
            // ---- version selection (D3) -----------------------------------------
            const versionArg = typeof args.version === 'string' && args.version ? args.version : undefined;
            let versionLabel;
            let parsed;
            if (versionArg === 'active' || versionArg === 'inactive') {
                parsed = await entry.client.readSource(ref.uri, { version: versionArg, signal: exec.signal });
                versionLabel = versionArg;
            }
            else if (versionArg && versionArg !== 'saved' && versionArg !== 'latest') {
                let versions;
                try {
                    versions = await entry.client.getVersions(ref.uri, { signal: exec.signal });
                }
                catch (error) {
                    if (isAdtServiceUnavailable(error)) {
                        throw new Error(`adt_object_read: version history is not available for ${ref.name} on this backend (HTTP ${error.status}); ` +
                            'use version "active"/"inactive"/"saved" or adt_object_versions to inspect history');
                    }
                    throw error;
                }
                const match = versions.find((v) => v.versionId === versionArg ||
                    v.versionId.endsWith(`/${versionArg}`) ||
                    v.contentUri?.includes(`version=${versionArg}`));
                if (!match?.contentUri) {
                    throw new Error(`adt_read_object: version '${versionArg}' not found in the history of ${ref.name} (known: ${versions
                        .map((v) => v.versionId.split('/').pop())
                        .join(', ')}; keywords active/inactive/saved)`);
                }
                const versionSource = await entry.client.getVersionSource(match.contentUri, { signal: exec.signal });
                parsed = { source: versionSource, properties: [] };
                versionLabel = match.versionId.split('/').pop() ?? versionArg;
            }
            else {
                parsed = await entry.client.readSource(ref.uri, { signal: exec.signal });
            }
            const properties = {};
            for (const p of parsed.properties)
                properties[p.key] = p.value;
            const description = properties['description'] ?? '';
            const rawLines = parsed.source.split('\n');
            const totalLines = parsed.source.endsWith('\n') ? rawLines.length - 1 : rawLines.length;
            // ---- Method-level window: `method` selects the METHOD … ENDMETHOD.
            // block; explicit startLine/endLine stay a separate addressing mode.
            const methodName = typeof args.method === 'string' ? args.method.trim() : undefined;
            if (methodName) {
                if (args.startLine !== undefined || args.endLine !== undefined) {
                    throw new Error('adt_read_object: `method` cannot be combined with `startLine`/`endLine` — the method picks the window');
                }
                const blocks = findMethodBlocks(parsed.source, methodName);
                if (blocks.length === 0) {
                    const known = [...new Set((parsed.source.match(/^\s*METHOD\s+([A-Za-z0-9_\/]+)/gim) ?? []).map((m) => m.trim().replace(/^METHOD\s+/i, '')))];
                    throw new Error(`adt_read_object: method "${methodName}" not found in ${ref.name} (${totalLines} lines)` +
                        (known.length ? `; methods defined here: ${known.join(', ')}` : '; no METHOD implementation found — is this a class?'));
                }
                if (blocks.length > 1) {
                    const occurrences = blocks.map((b, i) => `#${i + 1} lines ${b.startIdx + 1}..${b.endIdx + 1}`).join('; ');
                    throw new Error(`adt_read_object: method "${methodName}" is defined ${blocks.length} times (local classes?) — ${occurrences}. ` +
                        'Read the full source and use startLine/endLine to pick one.');
                }
                args = { ...args, startLine: blocks[0].startIdx + 1, endLine: blocks[0].endIdx + 1 };
            }
            const requestedStart = Number(args.startLine ?? 1);
            const requestedEnd = Number(args.endLine ?? totalLines);
            const startLine = Math.min(Math.max(Number.isFinite(requestedStart) ? requestedStart : 1, 1), Math.max(totalLines, 1));
            const endLine = Math.min(Math.max(Number.isFinite(requestedEnd) ? requestedEnd : totalLines, startLine), Math.max(totalLines, 1));
            const source = rawLines.slice(startLine - 1, endLine).join('\n');
            // Context cap (audit P3): a full read of a very large object used to
            // enter the context unchecked. The snapshot still holds the FULL
            // source — only the returned `source` is capped; read in
            // startLine/endLine windows for the rest.
            const MAX_SOURCE_CHARS = 200_000;
            let returned = source;
            let note;
            if (source.length > MAX_SOURCE_CHARS) {
                const kept = source.slice(0, MAX_SOURCE_CHARS);
                const keptLines = kept.split('\n').length - 1;
                returned = kept;
                note =
                    `source truncated at ${MAX_SOURCE_CHARS} chars (lines ${startLine}..${startLine + keptLines - 1} of ` +
                        `${totalLines}) — continue reading with startLine=${startLine + keptLines}`;
            }
            // Local snapshot (default on): the full source + its server-side hash.
            // This is what adt_edit_object matches against and what
            // adt_push_object verifies/uploads — the base of the OCC edit flow.
            // dsh-fs is OPTIONAL (audit D1): without it the read still succeeds
            // (edit later falls back to server-side matching).
            let localCopy;
            let snapshotHash;
            if (ctx?.get('fs') && args.snapshot !== false) {
                try {
                    localCopy = await saveSnapshot(ctx, entry.config.name, ref, parsed.source);
                    snapshotHash = hashSource(parsed.source);
                }
                catch {
                    // Snapshotting is an optimization of the edit flow, never a read
                    // failure — degrade silently (edit falls back to server matching).
                }
            }
            // Dependency-contract prologue (context: true): extracted from the
            // WINDOW text, so a method-level read scopes dependencies to the
            // method's own code (vsp ctxcomp behavior).
            let contextPrologue;
            if (args.context === true) {
                const built = await buildContextPrologue(entry.client, source, ref.name, {
                    maxDeps: args.contextDeps !== undefined ? Number(args.contextDeps) : undefined,
                    signal: exec.signal,
                });
                contextPrologue = built.prologue;
            }
            return {
                uri: ref.uri,
                name: ref.name,
                type: ref.type,
                source: returned,
                description: description || undefined,
                properties,
                startLine,
                endLine,
                totalLines,
                method: methodName || undefined,
                contextPrologue,
                versionLabel,
                localCopy,
                snapshotHash,
                note,
            };
        },
    });
    return [readObject];
}
//# sourceMappingURL=read.js.map