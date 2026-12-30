/**
 * adt_object_types — the creation-side discovery face, mirroring the official
 * ADT MCP toolset (abap_repository_list_creatable_types +
 * abap_object_validate_creation) in ONE consolidated tool:
 *
 *   - no `name`: the backend's authoritative creatable-type catalog
 *     (POST /repository/typestructure — labels, name lengths, URI templates,
 *     per-type capabilities: which types this system version lets you CREATE
 *     or VALIDATE at all)
 *   - with `name` + `type`: the per-type creation validation (dry-run before
 *     adt_write_object — name clashes, namespace rules, reserved words)
 */
import { defineTool } from '../tooldef.js';
import { TYPE_MAP } from '../resolve.js';
import { sessionCwd, DESTINATION_PARAM, destinationOf, isAdtServiceUnavailable, optStr, text, } from './common.js';
/** Map a short type (PROG) to its full ADT wire form (PROG/P) when known. */
function wireType(type) {
    const trimmed = type.trim();
    if (trimmed.includes('/'))
        return trimmed;
    return TYPE_MAP[trimmed.toUpperCase()]?.type ?? trimmed;
}
export function creatableTypeTools(deps) {
    const { registry } = deps;
    return [
        defineTool({
            name: 'adt_object_types',
            access: 'read',
            description: 'Creation-side discovery. WITHOUT `name`: the backend\'s authoritative catalog of object types this system ' +
                'version supports (labels, max name lengths, URI templates, capabilities like create/validate per type — the answer to ' +
                '"which types can I create HERE"). WITH `name` + `type`: the per-type creation VALIDATION (server-side dry run BEFORE ' +
                'adt_write_object — catches name clashes, namespace and reserved-name violations; SEVERITY=ERROR means the create would fail). ' +
                'Read-only — validation never writes. With `bindingTypes: true`: the service-binding type catalog (F12, `/businessservices/bindings/bindingtypes`). ' +
                "With `packageValueHelp`: one package-creation value help (A28) — 'softwarecomponents' | 'transportlayers' | 'applicationcomponents' | 'translationrelevances' | 'abaplanguageversions'.",
            parameters: {
                name: {
                    type: 'string',
                    description: 'Validate mode: the object name you plan to create. Omit to list the type catalog.',
                },
                type: {
                    type: 'string',
                    description: 'Validate mode: object type (short or ADT form), e.g. CLAS, TABL, PROG/P.',
                },
                description: { type: 'string', description: 'Validate mode: planned description.' },
                packageName: { type: 'string', description: 'Validate mode: target package.' },
                parentName: { type: 'string', description: 'Validate mode: parent object (function group for FUNC children).' },
                category: {
                    type: 'string',
                    description: 'List mode: only types of this category (as reported by the catalog).',
                },
                bindingTypes: {
                    type: 'boolean',
                    description: 'Service-binding types mode (F12): list binding types (name/description/data) instead of object types.',
                },
                packageValueHelp: {
                    type: 'string',
                    description: "Package creation value help (A28): 'softwarecomponents' | 'transportlayers' | 'applicationcomponents' | 'translationrelevances' | 'abaplanguageversions' — returns the named items (name/description/data).",
                },
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        bindingTypeCount: { type: 'integer' },
                        bindingTypes: {
                            type: 'array',
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    name: { type: 'string', required: true },
                                    description: { type: 'string' },
                                    data: { type: 'string' },
                                },
                            },
                        },
                        packageValueHelp: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                kind: { type: 'string', required: true },
                                count: { type: 'integer' },
                                items: {
                                    type: 'array',
                                    items: {
                                        type: 'object',
                                        additionalProperties: false,
                                        properties: {
                                            name: { type: 'string', required: true },
                                            description: { type: 'string' },
                                            data: { type: 'string' },
                                        },
                                    },
                                },
                            },
                        },
                        count: { type: 'integer' },
                        types: {
                            type: 'array',
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    objectType: { type: 'string', required: true },
                                    label: { type: 'string' },
                                    category: { type: 'string' },
                                    nameMaxLength: { type: 'integer' },
                                    parentObjectType: { type: 'string' },
                                    uriTemplate: { type: 'string' },
                                    capabilities: { type: 'array', items: { type: 'string' } },
                                },
                            },
                        },
                        validation: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                severity: { type: 'string' },
                                shortText: { type: 'string' },
                                ok: { type: 'boolean', required: true },
                            },
                        },
                    },
                },
                render: (_args, value) => {
                    if (value.packageValueHelp !== undefined) {
                        const v = value.packageValueHelp;
                        return text([
                            `Package value help (${v.kind}): ${v.count ?? v.items?.length ?? 0} item(s)`,
                            ...(v.items ?? []).map((i) => `- ${i.name}${i.data ? ` [${i.data}]` : ''}${i.description ? ` — ${i.description}` : ''}`),
                        ].join('\n'));
                    }
                    if (value.bindingTypes !== undefined) {
                        return text([
                            `Service binding types: ${value.bindingTypeCount ?? value.bindingTypes.length}`,
                            ...value.bindingTypes.map((b) => `- ${b.data ?? b.name}${b.name !== (b.data ?? b.name) ? ` (${b.name}${b.description ? `/${b.description}` : ''})` : ''}`),
                        ].join('\n'));
                    }
                    if (value.validation !== undefined) {
                        const v = value.validation;
                        return text([
                            `Creation validation: ${v.ok ? 'OK — the create would be accepted' : `BLOCKED (${v.severity ?? 'ERROR'})`}`,
                            ...(v.shortText ? [v.shortText] : []),
                        ].join('\n'));
                    }
                    const lines = [`Creatable object types: ${value.count}`];
                    for (const t of value.types ?? []) {
                        lines.push(`- ${t.objectType}${t.label ? ` — ${t.label}` : ''}` +
                            `${t.nameMaxLength ? ` (max ${t.nameMaxLength} chars)` : ''}` +
                            `${t.parentObjectType ? ` [child of ${t.parentObjectType}]` : ''}` +
                            `${t.capabilities?.length ? ` capabilities: ${t.capabilities.join(', ')}` : ''}`);
                    }
                    return text(lines.join('\n'));
                },
            },
            isConcurrencySafe: () => true,
            execute: async (args, exec) => {
                const entry = await registry.require(destinationOf(args), sessionCwd(exec));
                // ---- service binding types (F12) -------------------------------------
                if (args.bindingTypes === true) {
                    const bindingTypes = await entry.client.listBindingTypes({ signal: exec.signal });
                    return { bindingTypeCount: bindingTypes.length, bindingTypes };
                }
                // ---- package creation value help (A28) --------------------------------
                const valueHelpKind = optStr(args.packageValueHelp)?.trim().toLowerCase();
                if (valueHelpKind) {
                    const KINDS = [
                        'softwarecomponents',
                        'transportlayers',
                        'applicationcomponents',
                        'translationrelevances',
                        'abaplanguageversions',
                    ];
                    if (!KINDS.includes(valueHelpKind)) {
                        throw new Error(`adt_object_types: unknown packageValueHelp '${valueHelpKind}' (${KINDS.join(', ')})`);
                    }
                    const items = await entry.client.listPackageValueHelp(valueHelpKind, { signal: exec.signal });
                    return { packageValueHelp: { kind: valueHelpKind, count: items.length, items } };
                }
                // ---- validate one planned creation ----------------------------------
                const name = optStr(args.name)?.trim();
                if (name) {
                    const type = optStr(args.type)?.trim();
                    if (!type)
                        throw new Error('adt_object_types: validation needs both name and type');
                    let result;
                    try {
                        result = await entry.client.validateCreation(wireType(type), name, {
                            description: optStr(args.description),
                            packageName: optStr(args.packageName),
                            parentName: optStr(args.parentName),
                            signal: exec.signal,
                        });
                    }
                    catch (error) {
                        // REAL-SYSTEM EVIDENCE (deloitte-kic): a rejected creation comes
                        // back as HTTP 400 with the reason ("Class X already exists",
                        // namespace violations…) — that IS the validation result, not a
                        // transport failure. Service unavailability stays an error.
                        if (isAdtServiceUnavailable(error)) {
                            throw new Error(`Creation validation is not available for type '${type}' on destination '${entry.config.name}' (HTTP ${error.status}) — ` +
                                'this backend does not expose the per-type validation endpoint. Proceed via adt_write_object (its messages surface the same backend checks on failure).');
                        }
                        const status = error.status;
                        if (status === 400 || status === 409) {
                            result = {
                                severity: 'ERROR',
                                shortText: error instanceof Error ? error.message : String(error),
                                ok: false,
                            };
                        }
                        else {
                            throw error;
                        }
                    }
                    return {
                        validation: {
                            severity: result.severity,
                            shortText: result.shortText,
                            ok: result.ok ?? !(result.severity === 'ERROR' || result.severity === 'E'),
                        },
                    };
                }
                // ---- the creatable-type catalog -------------------------------------
                let types;
                try {
                    types = await entry.client.listCreatableTypes({ signal: exec.signal });
                }
                catch (error) {
                    if (isAdtServiceUnavailable(error)) {
                        throw new Error(`The type catalog is not available on destination '${entry.config.name}' (HTTP ${error.status}) — ` +
                            'this backend does not expose /repository/typestructure. The crud type matrix of adt_selfcheck is the fallback face.');
                    }
                    throw error;
                }
                const category = optStr(args.category)?.trim().toUpperCase();
                const filtered = category ? types.filter((t) => (t.category ?? '').toUpperCase() === category) : types;
                return {
                    count: filtered.length,
                    types: filtered.map((t) => ({
                        objectType: t.objectType,
                        label: t.label,
                        category: t.category,
                        nameMaxLength: t.nameMaxLength,
                        parentObjectType: t.parentObjectType,
                        uriTemplate: t.uriTemplate,
                        capabilities: t.capabilities,
                    })),
                };
            },
        }),
    ];
}
//# sourceMappingURL=createtypes.js.map