import { defineTool } from '../tooldef.js';
import { sessionCwd, DESTINATION_PARAM, OBJECTS_PARAM, assertExplicitTransport, assertObjectEditable, assertTransportCanActivate, destinationOf, requireObjectList, trimmedArgStr, text, } from './common.js';
import { resolveObjects, typeLabel } from '../resolve.js';
/** OBJECTS_PARAM without the `required: true` marker (inactive-list mode). */
const { required: _requiredObjects, ...OPTIONAL_OBJECTS_OBJECT } = OBJECTS_PARAM.objects;
export function lifecycleTools(deps) {
    const { registry } = deps;
    const activationOutput = {
        schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                success: { type: 'boolean', required: true },
                items: {
                    type: 'array',
                    required: true,
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            name: { type: 'string', required: true },
                            type: { type: 'string', required: true },
                            status: { type: 'string', required: true },
                            message: { type: 'string' },
                            errors: {
                                type: 'array',
                                required: true,
                                items: {
                                    type: 'object',
                                    additionalProperties: false,
                                    properties: {
                                        text: { type: 'string', required: true },
                                        line: { type: 'integer' },
                                        code: { type: 'string' },
                                    },
                                },
                            },
                        },
                    },
                },
                inactive: {
                    type: 'array',
                    description: 'Inactive-list mode (no `objects`): saved-but-inactive objects of the session/user.',
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            name: { type: 'string', required: true },
                            type: { type: 'string', required: true },
                            uri: { type: 'string', required: true },
                            category: { type: 'string' },
                        },
                    },
                },
                hints: {
                    type: 'array',
                    required: true,
                    items: { type: 'string' },
                    description: 'Actionable follow-up hints (include cascading, check-vs-activate scope).',
                },
            },
        },
        render: (_args, value) => text([
            value.inactive !== undefined
                ? `INACTIVE OBJECTS: ${value.inactive.length}`
                : value.success
                    ? 'ACTIVATION SUCCESSFUL'
                    : 'ACTIVATION FAILED',
            ...(value.inactive ?? []).map((o) => `- ${o.name} (${o.type})${o.category ? ` [${o.category}]` : ''} — ${o.uri}`),
            ...value.items.map((item) => {
                const lines = [`- ${item.name} [${typeLabel(item.type)}]: ${item.status}`];
                if (item.message)
                    lines.push(`  ${item.message}`);
                for (const e of item.errors) {
                    lines.push(`  ERROR${e.line ? ` at line ${e.line}` : ''}${e.code ? ` (${e.code})` : ''}: ${e.text}`);
                }
                return lines.join('\n');
            }),
            ...(value.hints ?? []).map((h) => `HINT: ${h}`),
        ].join('\n')),
    };
    const activate = defineTool({
        name: 'adt_activate',
        access: 'write',
        description: 'Activate ABAP development objects (CLAS, INTF, PROG + includes, FUGR, DDLS, TABL, …) on the system. Returns per-object status; syntax errors block activation. ' +
            'INACTIVE-LIST MODE (no `objects`): reads the saved-but-inactive worklist (activation oracle — name/type/uri per entry, optional `user` filter). ' +
            'IMPORTANT: activate ALL related objects in ONE call — `objects` accepts a list. Most backends do NOT cascade ' +
            'activation from a PROG main program (or FUGR) to its includes (TOP/SCR/...): a successful result for the main ' +
            'object alone does NOT mean the program is fully active. Pass the main object AND its includes together, and ' +
            'verify leftovers with adt_version_diff (saved vs active). Also note adt_check passing does NOT guarantee ' +
            'activation succeeds — the activation preaudit has a wider scope (cross-object consistency, main program + ' +
            'includes joint check, duplicate declarations). ' +
            'Pass `transport` when the objects\' package requires a transport request (see adt_transports).',
        parameters: {
            objects: OPTIONAL_OBJECTS_OBJECT,
            user: { type: 'string', description: 'Inactive-list mode: restrict to this user (default: the logged-on user).' },
            transport: { type: 'string', description: 'Transport request number, e.g. S4HK900001.' },
            checkOnly: { type: 'boolean', description: 'Syntax-check without activating (default false).' },
            action: {
                type: 'string',
                description: "SRVB only (F13): 'publish' | 'unpublish' runs the OData V2 publish/unpublish job of the service binding instead of a normal activation. The binding must be active first (adt_object_write type:'SRVB' activates it).",
            },
            serviceVersion: { type: 'string', description: "SRVB publish/unpublish: the service version (default 0001)." },
            ...DESTINATION_PARAM,
        },
        output: activationOutput,
        execute: async (args, exec) => {
            const entry = await registry.require(destinationOf(args), sessionCwd(exec));
            // Inactive-list mode (B8): no objects → saved-but-inactive worklist.
            // Read-only, so it works on every transport and needs no policy gate.
            const rawObjects = args.objects;
            if (rawObjects === undefined) {
                const inactive = await entry.client.listInactiveObjects({
                    user: typeof args.user === 'string'
                        ? args.user
                        : undefined,
                    signal: exec.signal,
                });
                return {
                    success: true,
                    items: [],
                    inactive: inactive.map((o) => ({
                        name: o.name,
                        type: o.type,
                        uri: o.uri,
                        category: o.category,
                    })),
                    hints: [
                        inactive.length === 0
                            ? 'no saved-but-inactive objects for this user — nothing pending activation'
                            : 'activate these objects together (pass them in `objects`) — related objects (mains + includes) must be activated in ONE call',
                    ],
                };
            }
            const checkOnly = args.checkOnly === true;
            const action = trimmedArgStr(args.action)?.toLowerCase();
            const isServiceJob = action === 'publish' || action === 'unpublish';
            if (action !== undefined && action !== '' && action !== 'activate' && !isServiceJob) {
                throw new Error(`adt_activate: unknown action '${action}' (publish | unpublish)`);
            }
            if (isServiceJob && checkOnly) {
                throw new Error('adt_activate: `checkOnly` cannot be combined with action publish/unpublish');
            }
            // Transport gate (plan §4.6): a real activation on the RFC bridge
            // would answer 200 while being a silent no-op — fail loudly instead.
            // The publish/unpublish jobs are plain REST jobs (not the activation
            // endpoint) and are not subject to this gate.
            if (!checkOnly && !isServiceJob)
                assertTransportCanActivate(entry);
            const inputs = requireObjectList(args, 'adt_activate');
            // A real activation is a mutation → strict resolution (a near-miss name
            // must error, not silently act on a fuzzy-matched different object).
            // checkOnly is a read-only pre-audit and stays lenient.
            const refs = await resolveObjects(entry.client, inputs, exec.signal, {
                strict: !checkOnly,
                toolName: 'adt_activate',
            });
            // Permission checks. checkOnly (syntax pre-audit) changes nothing and is
            // always allowed; a real activation is an edit and must satisfy the
            // policy for every object.
            const transport = trimmedArgStr(args.transport);
            assertExplicitTransport(entry.policy, transport, 'adt_activate');
            if (!checkOnly) {
                for (let i = 0; i < refs.length; i++) {
                    await assertObjectEditable(entry, refs[i], {
                        toolName: `adt_activate (${refs[i].name})`,
                        packageHint: inputs[i]?.packageName,
                        signal: exec.signal,
                    });
                }
            }
            // SRVB publish / unpublish job (F13).
            if (isServiceJob) {
                const nonSrvb = refs.find((r) => r.category !== 'SRVB');
                if (nonSrvb) {
                    throw new Error(`adt_activate: action ${action} is implemented for service bindings (SRVB) only — got ${nonSrvb.name} (${nonSrvb.type})`);
                }
                const version = trimmedArgStr(args.serviceVersion);
                const items = [];
                let allOk = true;
                for (const ref of refs) {
                    const r = await entry.client.publishSrvb(ref.name, { action: action, version, signal: exec.signal });
                    allOk = allOk && r.ok;
                    const message = [r.shortText, r.longText].filter(Boolean).join(' — ');
                    items.push({
                        name: ref.name,
                        type: ref.type,
                        status: r.ok ? 'SUCCESS' : 'ERROR',
                        message,
                        errors: r.ok ? [] : [{ text: r.longText || r.shortText || `${action} job answered SEVERITY=${r.severity}` }],
                    });
                }
                const serviceHints = [];
                if (!allOk) {
                    serviceHints.push(`${action} failed — the binding must be ACTIVE before the job runs (adt_object_write type:'SRVB' activates it), ` +
                        'and publish needs the exposed CDS metadata to load (see /IWBEP/ERROR_LOG); a failed publish can leave ' +
                        'gateway registration rows (IWSG/IWOM/IWSV) behind — clean them in /IWFND/MAINT_SERVICE');
                }
                return { success: allOk, items, hints: serviceHints };
            }
            const result = await entry.client.activate(refs, {
                transport,
                checkOnly,
                signal: exec.signal,
            });
            // Actionable follow-up hints (also part of the structured output):
            //  - a real (non-checkOnly) activation that succeeds for PROG/FUGR
            //    mains: most backends do NOT cascade to includes — say so before
            //    the agent mistakes "main activated" for "program fully active".
            //  - a failed activation: adt_check passing is NOT evidence it should
            //    have worked — the preaudit has a wider scope.
            const hints = [];
            const mains = refs.filter((r) => r.category === 'PROG' || r.category === 'FUGR');
            if (!checkOnly && result.success && mains.length > 0) {
                hints.push(`${mains.map((r) => r.name).join(', ')}: activation of a main program / function group does NOT cascade to its includes (TOP/SCR/...) on some backends — pass the main object AND its includes together in \`objects\` (one call), and verify leftovers with adt_version_diff (saved version vs active)`);
            }
            if (!result.success) {
                hints.push('activation failed — note that adt_check PASSING does not guarantee activation succeeds: the activation ' +
                    'preaudit has a wider scope (cross-object consistency, main program + includes joint check, duplicate ' +
                    'declarations). Fix the per-object errors above (line numbers refer to the current source) and ' +
                    're-activate with ALL related objects in one call');
            }
            return {
                success: result.success,
                items: result.items.map((i) => ({
                    name: i.name,
                    type: i.type,
                    status: i.status,
                    message: i.message,
                    errors: i.syntaxErrors.map((e) => ({
                        text: e.text,
                        line: e.line,
                        code: e.code,
                    })),
                })),
                hints,
            };
        },
    });
    const check = defineTool({
        name: 'adt_check',
        description: 'Run a syntax check (without activating) on ABAP objects. Reports per-object errors/warnings ' +
            '(each message carries the object it belongs to). ' +
            'SCOPE WARNING: this checkrun is narrower than the activation preaudit — PASSING here does NOT guarantee ' +
            'adt_activate will succeed (cross-object consistency, main program + includes joint checks and duplicate ' +
            'declarations are only caught at activation). Treat a pass as "no local syntax errors", not "ready".',
        parameters: {
            ...OBJECTS_PARAM,
            ...DESTINATION_PARAM,
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    success: { type: 'boolean', required: true },
                    messages: {
                        type: 'array',
                        required: true,
                        items: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                objectName: { type: 'string', required: true },
                                severity: { type: 'string', required: true },
                                text: { type: 'string', required: true },
                                line: { type: 'integer' },
                                code: { type: 'string' },
                            },
                        },
                    },
                    hints: {
                        type: 'array',
                        required: true,
                        items: { type: 'string' },
                        description: 'Scope caveats of the check vs the activation preaudit.',
                    },
                },
            },
            render: (_args, value) => text([
                value.success ? 'CHECK PASSED' : 'CHECK FAILED',
                ...value.messages.map((m) => `  ${m.objectName} ${m.severity}${m.line ? `:${m.line}` : ''}: ${m.text}`),
                ...(value.hints ?? []).map((h) => `HINT: ${h}`),
            ].join('\n')),
        },
        isConcurrencySafe: () => true,
        execute: async (args, exec) => {
            const entry = await registry.require(destinationOf(args), sessionCwd(exec));
            const inputs = requireObjectList(args, 'adt_check');
            const refs = await resolveObjects(entry.client, inputs, exec.signal);
            // The checkrun response carries no per-object attribution, so multi-
            // object checks run one checkrun per object and tag every message.
            // Syntax checks are cheap; correctness of attribution is worth the N
            // round-trips.
            const messages = [];
            for (const ref of refs) {
                const result = await entry.client.check([ref], { signal: exec.signal });
                for (const m of result.messages) {
                    messages.push({
                        objectName: ref.name,
                        severity: m.severity,
                        text: m.text,
                        line: m.line,
                        code: m.code,
                    });
                }
            }
            const success = messages.every((m) => m.severity !== 'E' && m.severity !== 'A');
            return {
                success,
                messages,
                hints: success
                    ? [
                        'syntax check passed — this does NOT guarantee activation will succeed: the activation preaudit has a wider scope (cross-object consistency, main program + includes joint check, duplicate declarations). When activation matters, run adt_activate (checkOnly for the preaudit-grade check) with ALL related objects in one call',
                    ]
                    : ['fix the errors above (line numbers refer to the current source); note activation can still surface additional cross-object errors adt_check does not see'],
            };
        },
    });
    return [activate, check];
}
//# sourceMappingURL=lifecycle.js.map