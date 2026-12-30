/**
 * B0 read-only capabilities (abap-atlas capability gap, 2026-12-30):
 *
 *   - adt_keyword_doc  (C9) — version-local ABAP/CDS/DCL language help
 *   - adt_element_info (D6) — element type/properties at a source position
 *                            or by dictionary full name
 *   - adt_format       (I7) — server pretty printer
 *   - adt_call         (A4) — read-only GET escape hatch under /sap/bc/adt
 *
 * All four are read-only (`access: 'read'`), need no policy gate and never
 * mutate SAP state. Live-verified on deloitte-kic (S4C), 2026-12-30.
 */
import { defineTool } from '../tooldef.js';
import { sessionCwd, DESTINATION_PARAM, OBJECT_REF_PARAMS, destinationOf, optStr, resolveToolObject, text, } from './common.js';
/** Strip HTML tags/scripts down to approximate plain text for the agent. */
function htmlToText(html) {
    return html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/\s+/g, ' ')
        .trim();
}
export function b0Tools(deps) {
    const { registry } = deps;
    const keywordDoc = defineTool({
        name: 'adt_keyword_doc',
        access: 'read',
        description: 'Read the version-local language documentation of this SAP system (C9): ABAP keyword/statement help ' +
            '(`family: "abap"`, default) and the CDS/DCL families (`dcl`, `ddl`, `ddla`, `ddlx`, `dras`). Use it to ' +
            'check syntax against the TARGET release instead of guessing. `query` selects the keyword/statement; ' +
            '`topic` reads an entry listed by a previous search. Returns plain text + title (HTML source stripped). ' +
            'On 7.5x backends the dcl/ddl families may answer 405 (service inactive) — the error says so.',
        parameters: {
            query: { type: 'string', required: true, description: 'Keyword / statement to look up, e.g. SELECT, DATA, DEFINE VIEW.' },
            family: {
                type: 'string',
                enum: ['abap', 'dcl', 'ddl', 'ddla', 'ddlx', 'dras'],
                description: 'Language family (default abap).',
            },
            topic: { type: 'string', description: 'Read one entry listed by a previous answer.' },
            language: { type: 'string', description: 'Documentation language, e.g. EN or ZH (default: session language).' },
            ...DESTINATION_PARAM,
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    family: { type: 'string', required: true },
                    query: { type: 'string', required: true },
                    topic: { type: 'string' },
                    title: { type: 'string' },
                    text: { type: 'string', required: true },
                    truncated: { type: 'boolean' },
                },
            },
            render: (_args, value) => {
                const head = `${value.family} documentation${value.title ? ` — ${value.title}` : ''}`;
                return text(`${head}\n\n${value.text}${value.truncated ? '\n… (truncated)' : ''}`);
            },
        },
        isConcurrencySafe: () => true,
        execute: async (args, exec) => {
            const entry = await registry.require(destinationOf(args), sessionCwd(exec));
            const doc = await entry.client.keywordDoc({
                query: String(args.query),
                family: optStr(args.family),
                topic: optStr(args.topic),
                language: optStr(args.language),
                signal: exec.signal,
            });
            const plain = htmlToText(doc.html);
            const MAX = 20_000;
            const truncated = plain.length > MAX;
            return {
                family: doc.family,
                query: String(args.query),
                topic: optStr(args.topic),
                title: doc.title,
                text: truncated ? plain.slice(0, MAX) : plain,
                truncated: truncated || undefined,
            };
        },
    });
    const elementInfo = defineTool({
        name: 'adt_element_info',
        access: 'read',
        description: 'Read the element information (editor hover / F2) of an ABAP element (D6): its type, length, data element, ' +
            'visibility and signature properties. Two forms: (1) POSITION — `type` + `name` (or `objectUri`) with 1-based ' +
            '`line` and `column` (the server reads the current source; an inline `source` may be passed for unsaved ' +
            'text); (2) FULL NAME — `fullName` (e.g. `SFLIGHT.CARRID`), supported by newer backends. A position that ' +
            'describes nothing (keyword/whitespace) answers `empty: true` — that is a verdict, not a failure.',
        parameters: {
            ...OBJECT_REF_PARAMS,
            fullName: { type: 'string', description: 'Dictionary full name, e.g. SFLIGHT.CARRID (alternative to the position form).' },
            line: { type: 'integer', description: 'Position form: 1-based line number.' },
            column: { type: 'integer', description: 'Position form: 1-based column.' },
            source: { type: 'string', description: 'Position form: source text to analyze instead of the active server source.' },
            ...DESTINATION_PARAM,
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    mode: { type: 'string', required: true },
                    name: { type: 'string' },
                    elementType: { type: 'string' },
                    properties: { type: 'object', additionalProperties: true, required: true },
                    empty: { type: 'boolean', required: true },
                    note: { type: 'string' },
                },
            },
            render: (_args, value) => {
                if (value.empty)
                    return text(`${value.mode}: empty element info (nothing to describe at this position/name)`);
                const lines = [
                    `${value.name ?? 'element'}${value.elementType ? ` (${value.elementType})` : ''} [${value.mode}]`,
                    ...Object.entries(value.properties).map(([k, v]) => `  ${k}: ${String(v)}`),
                ];
                return text(lines.join('\n'));
            },
        },
        isConcurrencySafe: () => true,
        execute: async (args, exec) => {
            const entry = await registry.require(destinationOf(args), sessionCwd(exec));
            const fullName = optStr(args.fullName);
            if (fullName) {
                const info = await entry.client.getElementInfoByFullName(fullName, { signal: exec.signal });
                return {
                    mode: 'fullName',
                    name: info.name,
                    elementType: info.type,
                    properties: info.properties,
                    empty: Object.keys(info.properties).length === 0 && !info.name,
                };
            }
            const line = Number(args.line);
            const column = Number(args.column);
            if (!Number.isInteger(line) || line < 1 || !Number.isInteger(column) || column < 1) {
                throw new Error('adt_element_info: position form needs integer `line` and `column` (1-based), or pass `fullName`');
            }
            const ref = await resolveToolObject(entry.client, args, exec.signal);
            const source = optStr(args.source) ?? (await entry.client.readSource(ref.uri, { signal: exec.signal })).source;
            const info = await entry.client.getElementInfoAt(ref.uri, line, column, source, { signal: exec.signal });
            return {
                mode: 'position',
                name: info.name,
                elementType: info.type,
                properties: info.properties,
                empty: Object.keys(info.properties).length === 0 && !info.name,
            };
        },
    });
    const format = defineTool({
        name: 'adt_format',
        access: 'read',
        description: 'Format ABAP source with the SAP server pretty printer (I7) — read-only (it only returns the formatted ' +
            'text; nothing is written; use adt_object_edit to persist it). Pass `source` to format text you hold, or ' +
            '`type` + `name` to format the object\'s ACTIVE source. `changed` is true when the output differs from the ' +
            'input; line breaks/case style follow the system\'s pretty-printer settings.',
        parameters: {
            ...OBJECT_REF_PARAMS,
            source: { type: 'string', description: 'Text to format (alternative to type + name).' },
            ...DESTINATION_PARAM,
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    via: { type: 'string', required: true },
                    name: { type: 'string' },
                    changed: { type: 'boolean', required: true },
                    inputLines: { type: 'integer', required: true },
                    outputLines: { type: 'integer', required: true },
                    source: { type: 'string', required: true },
                },
            },
            render: (_args, value) => text(`pretty-printed ${value.via}${value.name ? ` ${value.name}` : ''}: ${value.inputLines} → ${value.outputLines} line(s), ` +
                `${value.changed ? 'changed' : 'unchanged'}\n\`\`\`abap\n${value.source}\n\`\`\``),
        },
        isConcurrencySafe: () => true,
        execute: async (args, exec) => {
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
                const ref = await resolveToolObject(entry.client, args, exec.signal);
                input = (await entry.client.readSource(ref.uri, { version: 'active', signal: exec.signal })).source;
                via = 'object';
                name = ref.name;
            }
            const formatted = await entry.client.prettifySource(input, { signal: exec.signal });
            const countLines = (s) => (s.endsWith('\n') ? s.split('\n').length - 1 : s.split('\n').length);
            return {
                via,
                name,
                changed: formatted !== input,
                inputLines: countLines(input),
                outputLines: countLines(formatted),
                source: formatted,
            };
        },
    });
    const call = defineTool({
        name: 'adt_call',
        access: 'read',
        description: 'Read-only GET escape hatch for long-tail ADT endpoints (A4): call any GET resource under `/sap/bc/adt/` ' +
            'that has no dedicated tool yet (e.g. `/sap/bc/adt/repository/nodepath?...`). GET only — writes are ' +
            'impossible through this tool; controlled `datapreview` paths and `$batch` are refused (use adt_data_preview / ' +
            'adt_batch). Returns the HTTP status, content type and a size-capped body.',
        parameters: {
            path: {
                type: 'string',
                required: true,
                description: 'ADT path starting with /sap/bc/adt/ (query string allowed).',
            },
            accept: { type: 'string', description: 'Accept header (default accepts xml/json/text).' },
            maxBytes: { type: 'integer', description: 'Body cap in bytes (default 50000, clamped 1000..500000).' },
            ...DESTINATION_PARAM,
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    path: { type: 'string', required: true },
                    status: { type: 'integer', required: true },
                    contentType: { type: 'string' },
                    bytes: { type: 'integer', required: true },
                    truncated: { type: 'boolean', required: true },
                    body: { type: 'string', required: true },
                },
            },
            render: (_args, value) => text(`GET ${value.path} → HTTP ${value.status}${value.contentType ? ` (${value.contentType})` : ''}, ${value.bytes} byte(s)\n${value.body}${value.truncated ? '\n… (truncated)' : ''}`),
        },
        isConcurrencySafe: () => true,
        execute: async (args, exec) => {
            const entry = await registry.require(destinationOf(args), sessionCwd(exec));
            const rawPath = String(args.path).trim();
            if (!rawPath.startsWith('/sap/bc/adt/')) {
                throw new Error("adt_call: path must start with '/sap/bc/adt/'");
            }
            if (rawPath.includes('..') || rawPath.startsWith('//')) {
                throw new Error('adt_call: path traversal is not allowed');
            }
            const lower = rawPath.toLowerCase();
            if (lower.startsWith('/sap/bc/adt/datapreview') || lower.includes('/$batch')) {
                throw new Error('adt_call: datapreview and $batch paths are controlled — use adt_data_preview / adt_batch');
            }
            const requested = typeof args.maxBytes === 'number' ? args.maxBytes : 50_000;
            const maxBytes = Math.min(Math.max(Math.floor(requested), 1000), 500_000);
            const res = await entry.client.rawGet(rawPath, { accept: optStr(args.accept), signal: exec.signal });
            const truncated = res.text.length > maxBytes;
            return {
                path: rawPath,
                status: res.status,
                contentType: res.contentType,
                bytes: res.text.length,
                truncated,
                body: truncated ? res.text.slice(0, maxBytes) : res.text,
            };
        },
    });
    return [keywordDoc, elementInfo, format, call];
}
//# sourceMappingURL=b0.js.map