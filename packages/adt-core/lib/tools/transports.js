import { defineTool } from '../tooldef.js';
import { sessionCwd, DESTINATION_PARAM, OBJECT_REF_PARAMS, VERSION_FEED_META_PROPERTIES, destinationOf, isAdtServiceUnavailable, optStr, resolveToolObject, text } from './common.js';
import { diffLines, unifiedDiff } from './versions.js';
import { TYPE_MAP } from '../resolve.js';
/** Transport item (contained object) schema shared by the list and one-request shapes of adt_transports. */
const TRANSPORT_ITEM_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        name: { type: 'string', required: true },
        type: { type: 'string', required: true },
        action: { type: 'string', required: true },
        description: { type: 'string' },
    },
};
/**
 * Transport header fields (shared vocabulary). This OPTIONAL form fits the
 * one-request view of the merged `adt_transports` output — the list branch
 * omits these fields entirely, so the top-level schema must not require
 * them; the list-item schema re-declares them required (see below).
 */
const TRANSPORT_META_PROPERTIES = {
    description: { type: 'string' },
    status: { type: 'string' },
    category: { type: 'string' },
    owner: { type: 'string' },
    system: { type: 'string' },
    client: { type: 'string' },
    modifiable: { type: 'boolean' },
};
/** List items always carry the full header — the required form. */
const TRANSPORT_META_REQUIRED_PROPERTIES = {
    description: { type: 'string', required: true },
    status: { type: 'string', required: true },
    category: { type: 'string', required: true },
    owner: { type: 'string', required: true },
    system: { type: 'string', required: true },
    client: { type: 'string', required: true },
    modifiable: { type: 'boolean', required: true },
};
export function transportTools(deps) {
    const { registry } = deps;
    const objectVersions = defineTool({
        name: 'adt_object_versions',
        access: 'read',
        description: 'Read the version history (Atom feed) of a source object. Each version carries the transport request ' +
            '(or open task) it was saved into — a read-only way to map objects to transports without locking. ' +
            'Gated by the enableTransports policy knob (the feed exposes transport request numbers — audit P3).',
        parameters: {
            ...OBJECT_REF_PARAMS,
            ...DESTINATION_PARAM,
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    objectUri: { type: 'string', required: true },
                    versions: {
                        type: 'array',
                        required: true,
                        items: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                ...VERSION_FEED_META_PROPERTIES,
                                transportDescription: { type: 'string' },
                            },
                        },
                    },
                },
            },
            render: (_args, value) => {
                const lines = [`Versions of ${value.objectUri}: ${value.versions.length}`];
                for (const v of value.versions) {
                    lines.push(`- ${v.versionId}${v.updatedAt ? ` ${v.updatedAt}` : ''}${v.author ? ` by ${v.author}` : ''}` +
                        (v.transportRequest ? ` -> ${v.transportRequest}${v.transportDescription ? ` (${v.transportDescription})` : ''}` : ''));
                }
                return text(lines.join('\n'));
            },
        },
        isConcurrencySafe: () => true,
        execute: async (args, exec) => {
            const entry = await registry.require(destinationOf(args), sessionCwd(exec));
            // The feed reveals transport request numbers (audit P3 information
            // leak): same gate as the rest of the transport tool family.
            entry.policy.assertTransportsEnabled('adt_object_versions');
            const ref = await resolveToolObject(entry.client, args, exec.signal);
            let versions;
            try {
                versions = await entry.client.getVersions(ref.uri, { signal: exec.signal });
            }
            catch (error) {
                if (isAdtServiceUnavailable(error)) {
                    throw new Error(`Version history (versions feed) is not available for ${ref.name} on this backend (HTTP ${error.status}); ` +
                        'use adt_transports to map objects to transports instead');
                }
                throw error;
            }
            return {
                objectUri: ref.uri,
                versions: versions.map((v) => ({
                    versionId: v.versionId,
                    author: v.author,
                    updatedAt: v.updatedAt,
                    title: v.title,
                    transportRequest: v.transportRequest,
                    transportDescription: v.transportDescription,
                })),
            };
        },
    });
    // adt_transports — D-group consolidation (docs/tool-consolidation-plan.md
    // §5): the former adt_list_transports / adt_get_transport pair became ONE
    // tool. No `number` = the (filtered) list of the current user's requests;
    // `number` = that request with its contained objects.
    const transports = defineTool({
        name: 'adt_transports',
        access: 'read',
        description: 'Transport requests (CTO, Transport Organizer / SE10 / SE09). WITHOUT `number`: the list of the current user\'s ' +
            'requests — number, status, category, owner and (optionally) contained objects. Use `status: "modifiable"` (or the ' +
            'backend code "D") to show only open (unreleased) requests — the ones still being worked on. Useful before activation ' +
            'or release operations. WITH `number`: one request including its contained objects (items). WITH `number` + ' +
            '`diff:true`: the unified diff of what the request CHANGED — the review material before the (human) release ' +
            'decision (version-feed synthesis: per object, the version saved into this request vs its predecessor; `objects` ' +
            'narrows to specific names; `context` sets diff context lines). NOTE: version histories (adt_object_versions) ' +
            'record TASK-level numbers; querying a task number returns its PARENT request — compare `number` in the output ' +
            'with what you asked for and use the returned parent number for follow-ups. Semantic status words are translated ' +
            'to the backend letter codes, and the result is additionally filtered client-side; when a backend rejects the ' +
            'server-side status parameter the list is re-fetched unfiltered and filtered locally — but ALWAYS cross-check ' +
            'with the one-request form / adt_object_versions before concluding a request does not exist.',
        parameters: {
            number: {
                type: 'string',
                description: 'One request in full, e.g. S4HK900001. Omit to list the current user\'s requests.',
            },
            diff: {
                type: 'boolean',
                description: 'With `number`: return the unified diff of what the request CHANGED (per object: version saved into this ' +
                    'request vs its predecessor; read-only; release stays a human decision). Omit/false keeps the detail form.',
            },
            objects: {
                type: 'array',
                items: { type: 'string' },
                description: "With `number` + `diff:true`: optional allowlist of object names (case-insensitive) — omit to diff every object.",
            },
            context: {
                type: 'integer',
                description: 'With `number` + `diff:true`: unified-diff context lines (default 3, clamped to 0–10).',
            },
            allUsers: { type: 'boolean', description: 'List: transports of all users (default false).' },
            status: {
                type: 'string',
                description: 'List: filter by release state (default "all"): "modifiable" = open/unreleased requests (alias "D"), ' +
                    '"released" = published (aliases "R"/"L"), "all" = no filter. Other values are forwarded to the ' +
                    'backend as the `status` query parameter.',
            },
            ...DESTINATION_PARAM,
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    // one-request shape
                    number: { type: 'string' },
                    requestedNumber: {
                        type: 'string',
                        description: 'The number as asked for — differs from `number` when a task was resolved to its parent request.',
                    },
                    note: { type: 'string', description: 'Present when the requested number resolved to a different request (task → parent).' },
                    items: {
                        type: 'array',
                        items: TRANSPORT_ITEM_SCHEMA,
                    },
                    ...TRANSPORT_META_PROPERTIES,
                    // diff shape (number + diff:true)
                    objectCount: { type: 'integer', description: 'Diff shape: number of objects in the request (after the allowlist).' },
                    diffed: { type: 'integer', description: 'Diff shape: number of objects with a text diff.' },
                    results: {
                        type: 'array',
                        description: 'Diff shape: per-object diff result.',
                        items: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                name: { type: 'string', required: true },
                                type: { type: 'string' },
                                status: {
                                    type: 'string',
                                    required: true,
                                    description: 'diffed | changed-no-source | no-versions | no-version-in-request | skipped | error',
                                },
                                added: { type: 'integer' },
                                removed: { type: 'integer' },
                                diff: { type: 'string' },
                                note: { type: 'string' },
                            },
                        },
                    },
                    // list shape
                    transports: {
                        type: 'array',
                        items: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                number: { type: 'string', required: true },
                                ...TRANSPORT_META_REQUIRED_PROPERTIES,
                                target: { type: 'string' },
                                items: {
                                    type: 'array',
                                    items: TRANSPORT_ITEM_SCHEMA,
                                },
                            },
                        },
                    },
                },
            },
            render: (_args, value) => {
                if (value.transports !== undefined) {
                    return text([
                        `Transport requests: ${value.transports.length}`,
                        ...value.transports.map((t) => {
                            const lines = [
                                `- ${t.number} [${t.status}${t.modifiable ? '' : ' (released)'}] ${t.category} ${t.owner}: ${t.description}`,
                            ];
                            for (const item of t.items ?? []) {
                                lines.push(`    ${item.action} ${item.name} (${item.type})`);
                            }
                            return lines.join('\n');
                        }),
                    ].join('\n'));
                }
                if (value.results !== undefined) {
                    const lines = [`Transport ${value.number}: ${value.objectCount} objects, ${value.diffed} text-diffed`];
                    if (value.note)
                        lines.push(`Note: ${value.note}`);
                    for (const r of value.results) {
                        lines.push('', `── ${r.name}${r.type ? ` (${r.type})` : ''} — ${r.status}`);
                        if (r.status === 'diffed')
                            lines.push(`   +${r.added ?? 0} -${r.removed ?? 0}`);
                        if (r.note)
                            lines.push(`   ${r.note}`);
                        if (r.diff)
                            lines.push(r.diff);
                    }
                    return text(lines.join('\n'));
                }
                return text([
                    `${value.number} [${value.status}] ${value.category} ${value.owner}: ${value.description} (${value.system}/${value.client})` +
                        (value.note ? `\n  ⚠ ${value.note}` : ''),
                    ...(value.items ?? []).map((i) => `  ${i.action} ${i.name} (${i.type}) — ${i.description ?? ''}`),
                ].join('\n'));
            },
        },
        isConcurrencySafe: () => true,
        execute: async (args, exec) => {
            const entry = await registry.require(destinationOf(args), sessionCwd(exec));
            // Read-only: the transport FAMILY gate still applies, but the request
            // number itself is not policed — only edits (write/activate/release of
            // content) are constrained by allowedTransports.
            entry.policy.assertTransportsEnabled('adt_transports');
            // ---- one request ------------------------------------------------------
            const number = optStr(args.number);
            if (number) {
                // ---- diff form (number + diff:true; merged adt_transport_diff — C3)
                // The review material for the (human) release decision: there is NO
                // server-side diff endpoint — object list from the organizer + version
                // feed per object, pick the version saved into this request vs its
                // predecessor, fetch both contents, diff locally. Same policy gate as
                // the former tool: enableTransports (above) + allowedTransports.
                if (args.diff === true) {
                    entry.policy.assertTransportAllowed(number.trim(), 'adt_transports (diff)');
                    const transport = await entry.client.getTransport(number, { signal: exec.signal });
                    const requestNumber = (transport.number ?? number).toUpperCase();
                    const allow = new Set((args.objects ?? []).map((n) => String(n).trim().toUpperCase()));
                    const context = Math.min(Math.max(Number(args.context ?? 3) || 0, 0), 10);
                    const items = (transport.items ?? []).filter((i) => allow.size === 0 || allow.has(i.name.trim().toUpperCase()));
                    const results = [];
                    let diffed = 0;
                    const notes = [];
                    if (transport.number && number.toUpperCase() !== requestNumber) {
                        notes.push(`requested ${number.toUpperCase()} resolved to request ${requestNumber}`);
                    }
                    const seen = new Set();
                    for (const item of items) {
                        const base = { name: item.name, type: item.type };
                        // Real CTO backends repeat objects across tasks and inject RELE
                        // release-note pseudo-items (deloitte-kic evidence) — dedupe, and
                        // skip the noise.
                        const key = `${item.type}/${item.name}`.toUpperCase();
                        if (item.type.toUpperCase() === 'RELE' || seen.has(key))
                            continue;
                        seen.add(key);
                        // Real organizer items carry NO object URI (only the mock does):
                        // derive it from the type's URI template when possible.
                        const typeKey = item.type.split('/')[0]?.toUpperCase() ?? '';
                        const uriPrefix = TYPE_MAP[typeKey]?.uriPrefix;
                        const objectUri = item.uri || (uriPrefix ? `${uriPrefix}${item.name.toLowerCase()}` : '');
                        if (!objectUri) {
                            results.push({ ...base, status: 'changed-no-source', note: 'no object URI and no known URI template for this type' });
                            continue;
                        }
                        let versions;
                        try {
                            versions = await entry.client.getVersions(objectUri, { signal: exec.signal });
                        }
                        catch {
                            // Non-source objects (DDIC metadata, packages) have no version feed.
                            results.push({ ...base, status: 'changed-no-source', note: 'no version feed (non-source object)' });
                            continue;
                        }
                        // The feed is not reliably ordered — sort newest first (timestamp,
                        // then number desc), then find the version recorded into this request.
                        const sorted = [...versions].sort((a, b) => {
                            const ta = a.updatedAt ?? '';
                            const tb = b.updatedAt ?? '';
                            if (ta !== tb)
                                return tb < ta ? -1 : 1;
                            return (b.versionId ?? '').localeCompare(a.versionId ?? '');
                        });
                        const requestSet = new Set([requestNumber]);
                        const currentIndex = sorted.findIndex((v) => v.transportRequest && requestSet.has(v.transportRequest.toUpperCase()));
                        if (currentIndex < 0) {
                            results.push({ ...base, status: 'no-version-in-request', note: 'no version recorded under this request (task-level numbers may differ)' });
                            continue;
                        }
                        // Predecessor: the next older version that is not the active baseline
                        // of the SAME request (00000 = ACTIVE entry).
                        let previous = sorted[currentIndex + 1];
                        if (previous?.versionId === '00000' && previous.transportRequest && requestSet.has(previous.transportRequest.toUpperCase())) {
                            previous = sorted[currentIndex + 2];
                        }
                        const current = sorted[currentIndex];
                        if (!current.contentUri || !previous?.contentUri) {
                            results.push({
                                ...base,
                                status: 'changed-no-source',
                                note: current.contentUri ? 'predecessor version has no content' : 'version has no content URI',
                            });
                            continue;
                        }
                        try {
                            const [newText, oldText] = await Promise.all([
                                entry.client.getVersionSource(current.contentUri, { signal: exec.signal }),
                                entry.client.getVersionSource(previous.contentUri, { signal: exec.signal }),
                            ]);
                            const ops = diffLines(oldText, newText);
                            const added = ops.filter((op) => op.kind === '+').length;
                            const removed = ops.filter((op) => op.kind === '-').length;
                            const diff = unifiedDiff(oldText, newText, context);
                            diffed++;
                            results.push({
                                ...base,
                                status: 'diffed',
                                added,
                                removed,
                                diff: diff || undefined,
                                note: diff ? undefined : 'no textual change between the two versions (metadata-only change)',
                            });
                        }
                        catch (error) {
                            results.push({
                                ...base,
                                status: 'error',
                                note: `content fetch failed: ${error instanceof Error ? error.message : String(error)}`,
                            });
                        }
                    }
                    if (items.length === 0) {
                        notes.push('the request carries no matching objects (or is empty)');
                    }
                    return {
                        number: requestNumber,
                        objectCount: seen.size,
                        diffed,
                        results,
                        note: notes.length ? notes.join('; ') : undefined,
                    };
                }
                const t = await entry.client.getTransport(number, { signal: exec.signal });
                // Real CTO backends resolve a TASK number to its parent REQUEST (version
                // feeds record task-level numbers) — surface that mapping explicitly so
                // agents do not wonder why the header shows another number.
                const requestedNumber = number.toUpperCase();
                const taskNote = t.number && requestedNumber !== t.number.toUpperCase()
                    ? `requested ${requestedNumber} is a task (or unknown) number — the backend resolved it to request ${t.number}; ` +
                        `use ${t.number} for follow-ups`
                    : undefined;
                return {
                    number: t.number,
                    requestedNumber: taskNote ? requestedNumber : undefined,
                    description: t.description,
                    status: t.status,
                    category: t.category,
                    owner: t.owner,
                    system: t.system,
                    client: t.client,
                    modifiable: t.modifiable,
                    note: taskNote,
                    items: (t.items ?? []).map((i) => ({
                        name: i.name,
                        type: i.type,
                        action: i.action,
                        description: i.description,
                    })),
                };
            }
            // ---- the list ---------------------------------------------------------
            const list = await entry.client.listTransports({
                allUsers: args.allUsers === true,
                status: typeof args.status === 'string' ? args.status : 'all',
                signal: exec.signal,
            });
            return {
                transports: list.map((t) => ({
                    number: t.number,
                    description: t.description,
                    status: t.status,
                    category: t.category,
                    owner: t.owner,
                    system: t.system,
                    client: t.client,
                    modifiable: t.modifiable,
                    target: t.target,
                    items: t.items?.map((i) => ({
                        name: i.name,
                        type: i.type,
                        action: i.action,
                        description: i.description,
                    })),
                })),
            };
        },
    });
    // NOTE: adt_release_transport is deliberately NOT exposed as a tool.
    // Releasing a transport is irreversible (objects leave the system) and the
    // decision needs human judgement (import order, release windows, buffer
    // state) — an agent should stage everything up to a releasable request and
    // leave the final release to a person. The protocol client still implements
    // releaseTransport() for future, explicitly-gated use.
    // adt_transport_diff (the request-content unified diff) is merged into
    // adt_transports {number, diff:true} (C3, docs/toolset-consolidation.md).
    return [objectVersions, transports];
}
//# sourceMappingURL=transports.js.map