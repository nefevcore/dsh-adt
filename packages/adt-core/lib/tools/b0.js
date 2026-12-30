/**
 * B0 read-only capabilities (abap-atlas capability gap, 2026-12-30):
 *
 *   - adt_keyword_doc  (C9) — version-local ABAP/CDS/DCL language help
 *   - adt_call         (A4) — read-only GET escape hatch under /sap/bc/adt
 *
 * Former B0 tools folded into `adt_object_read` parts (docs/toolset-consolidation.md):
 *   - adt_element_info (D6) → {part:'elementInfo'}   (C1)
 *   - adt_format       (I7) → {part:'formatted'}     (C2)
 * Their engines live in fsops.ts.
 *
 * All are read-only (`access: 'read'`), need no policy gate and never
 * mutate SAP state. Live-verified on deloitte-kic (S4C), 2026-12-30.
 */
import { defineTool } from '../tooldef.js';
import { sessionCwd, DESTINATION_PARAM, destinationOf, optStr, text } from './common.js';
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
    return [keywordDoc, call];
}
//# sourceMappingURL=b0.js.map