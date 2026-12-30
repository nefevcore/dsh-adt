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
                "With `packageValueHelp`: one package-creation value help (A28) — 'softwarecomponents' | 'transportlayers' | 'applicationcomponents' | 'translationrelevances' | 'abaplanguageversions'. " +
                'With `generators: true`: the repository object generators advertised by this backend (RAP UI/Web API service wizards + business configuration; `/repository/generators` Atom feed). ' +
                "With `generator` (an id from that list) + optional `generatorPart` ('content' default | 'schema' | 'uiconfig') and `referencedObject` (URI, required by content on real backends): " +
                "read that generator's wizard definition JSON (content = pre-filled input structure; schema = JSON Schema; uiconfig = `sap.adt.*` form annotations). " +
                "With `bdefImplementationTypes: true`: the BDEF implementation-type values named-item list (`/bo/behaviordefinitions/implementationtypevalues{?name}`) — pass `entityName` (a CDS view entity suitable for a behavior definition, e.g. I_SALESORDERITEM) to get its allowed types (`Managed;Unmanaged`; 422 when the entity is not suitable). " +
                'With `classificationTypes: true`: the object-type names the classification API accepts (`/classifications/api/supportedTypes`).',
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
                behaviorDefinition: {
                    type: 'string',
                    description: 'Validate mode (CLAS/INTF, B1): behavior definition the planned behavior-pool class would implement (query param `behaviorDefinition`; real backends reject an erroneous BDEF — kic: HTTP 400 BehaviorImplementationGenerationError).',
                },
                superClass: {
                    type: 'string',
                    description: 'Validate mode (CLAS/INTF, B1): planned superclass name (query param `superClass`; real backends reject a nonexistent class — kic: HTTP 400 InvalidClifName).',
                },
                template: {
                    type: 'string',
                    description: 'Validate mode (CLAS/INTF, B1): ABAP source template name (query param `template`, e.g. IF_BEHAVIOR_CLASS_GENERATION).',
                },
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
                generators: {
                    type: 'boolean',
                    description: 'Repository object generators mode: list the generators advertised by the backend (feed entries with id/title/summary and part links content/schema/uiconfig/…).',
                },
                generator: {
                    type: 'string',
                    description: "Generator read mode: generator id from the `generators` list (e.g. 'uiservice', 'webapiservice', 'smbc').",
                },
                generatorPart: {
                    type: 'string',
                    enum: ['content', 'schema', 'uiconfig'],
                    description: "Generator read mode: which generator resource to fetch — 'content' (default, pre-filled wizard JSON), 'schema' (JSON Schema), 'uiconfig' (form annotations).",
                },
                referencedObject: {
                    type: 'string',
                    description: "Generator read mode: referenced object URI passed as `referencedObject` (e.g. '/sap/bc/adt/bo/behaviordefinitions/z162969_demo1'). Required by the content form on real backends.",
                },
                bdefImplementationTypes: {
                    type: 'boolean',
                    description: 'BDEF implementation-type values mode: list the allowed implementation types (named items) for a behavior definition — global list without `entityName`, or the values for one CDS entity with `entityName`.',
                },
                entityName: {
                    type: 'string',
                    description: 'bdefImplementationTypes mode: CDS view entity name passed as the `name` query parameter (e.g. I_SALESORDERITEM). Real backends answer 422 when the entity is not suitable for creating a behavior definition.',
                },
                classificationTypes: {
                    type: 'boolean',
                    description: 'Classification types mode: list the object-type names supported by the backend classification API (named items).',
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
                        generatorCount: { type: 'integer' },
                        generators: {
                            type: 'array',
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    id: { type: 'string', required: true },
                                    title: { type: 'string' },
                                    summary: { type: 'string' },
                                    contentSrc: { type: 'string' },
                                    links: {
                                        type: 'array',
                                        required: true,
                                        items: {
                                            type: 'object',
                                            additionalProperties: false,
                                            properties: {
                                                rel: { type: 'string', required: true },
                                                href: { type: 'string', required: true },
                                                type: { type: 'string' },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                        generator: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                id: { type: 'string', required: true },
                                part: { type: 'string', required: true },
                                referencedObject: { type: 'string' },
                                contentType: { type: 'string', required: true },
                                bytes: { type: 'integer', required: true },
                                data: { type: 'object', additionalProperties: true },
                            },
                        },
                        bdefImplementationTypes: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                entityName: { type: 'string' },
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
                        classificationTypes: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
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
                    if (value.generator !== undefined) {
                        const g = value.generator;
                        const lines = [
                            `Generator ${g.id} — ${g.part}${g.referencedObject ? ` for ${g.referencedObject}` : ''} (${g.bytes} bytes, ${g.contentType})`,
                            JSON.stringify(g.data ?? {}, null, 2),
                        ];
                        const rendered = lines.join('\\n');
                        return text(rendered.length > 6000 ? `${rendered.slice(0, 6000)}\\n… (truncated; full JSON in the structured result)` : rendered);
                    }
                    if (value.classificationTypes !== undefined) {
                        const c = value.classificationTypes;
                        return text([
                            `Classification supported types: ${c.count ?? c.items?.length ?? 0}`,
                            ...(c.items ?? []).map((i) => `- ${i.name}${i.description ? ` — ${i.description}` : ''}${i.data ? ` [${i.data}]` : ''}`),
                        ].join('\\n'));
                    }
                    if (value.bdefImplementationTypes !== undefined) {
                        const b = value.bdefImplementationTypes;
                        return text([
                            `BDEF implementation types${b.entityName ? ` for ${b.entityName}` : ''}: ${b.count ?? b.items?.length ?? 0} value(s)`,
                            ...(b.items ?? []).map((i) => `- ${i.name}${i.data ? ` — ${i.data}` : ''}${i.description ? ` (${i.description})` : ''}`),
                        ].join('\\n'));
                    }
                    if (value.generators !== undefined) {
                        const lines = [`Object generators: ${value.generatorCount ?? value.generators.length}`];
                        for (const g of value.generators) {
                            const parts = g.links
                                .map((l) => l.rel.split('/').pop() ?? l.rel)
                                .filter((part) => ['content', 'schema', 'uiconfig', 'preview', 'validation'].includes(part));
                            lines.push(`- ${g.id}${g.title ? ` — ${g.title}` : ''}${g.summary ? ` (${g.summary})` : ''}` +
                                (parts.length ? ` [${parts.join(', ')}]` : ''));
                        }
                        return text(lines.join('\\n'));
                    }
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
                // ---- repository object generators (RAP / business configuration) ------
                if (args.generators === true) {
                    const generators = await entry.client.listGenerators({ signal: exec.signal });
                    return { generatorCount: generators.length, generators };
                }
                const generatorId = optStr(args.generator)?.trim();
                if (generatorId) {
                    const partRaw = (optStr(args.generatorPart) ?? 'content').trim().toLowerCase();
                    const PARTS = ['content', 'schema', 'uiconfig'];
                    if (!PARTS.includes(partRaw)) {
                        throw new Error(`adt_object_types: unknown generatorPart '${partRaw}' (${PARTS.join(', ')})`);
                    }
                    const part = partRaw;
                    const referencedObject = optStr(args.referencedObject)?.trim();
                    const generators = await entry.client.listGenerators({ signal: exec.signal });
                    const generator = generators.find((g) => g.id.toLowerCase() === generatorId.toLowerCase());
                    if (!generator) {
                        throw new Error(`adt_object_types: unknown generator '${generatorId}' (available: ${generators.map((g) => g.id).join(', ') || 'none'})`);
                    }
                    const link = generator.links.find((l) => l.rel.toLowerCase().endsWith(`/generator/${part}`));
                    if (!link) {
                        throw new Error(`adt_object_types: generator '${generator.id}' exposes no '${part}' link`);
                    }
                    if (part === 'content' && !referencedObject) {
                        throw new Error("adt_object_types: generator part 'content' needs `referencedObject` — the URI of the referenced object " +
                            "(e.g. '/sap/bc/adt/bo/behaviordefinitions/z162969_demo1'); real backends answer 400 Parameter referencedObject could not be found without it");
                    }
                    const resource = await entry.client.readGeneratorResource(link.href, {
                        referencedObject,
                        signal: exec.signal,
                    });
                    let parsed;
                    try {
                        parsed = JSON.parse(resource.text);
                    }
                    catch {
                        throw new Error(`adt_object_types: generator '${generator.id}/${part}' did not return JSON (content-type ${resource.contentType || 'unknown'}): ${resource.text.slice(0, 200)}`);
                    }
                    const data = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
                        ? parsed
                        : Array.isArray(parsed)
                            ? { items: parsed }
                            : { value: parsed };
                    return {
                        generator: {
                            id: generator.id,
                            part,
                            ...(referencedObject ? { referencedObject } : {}),
                            contentType: resource.contentType,
                            bytes: resource.bytes,
                            data,
                        },
                    };
                }
                // ---- classification supported types (C12) -----------------------------
                if (args.classificationTypes === true) {
                    const items = await entry.client.listClassificationTypes({ signal: exec.signal });
                    return { classificationTypes: { count: items.length, items } };
                }
                // ---- BDEF implementation-type values ----------------------------------
                if (args.bdefImplementationTypes === true) {
                    const entityName = optStr(args.entityName)?.trim();
                    let items;
                    try {
                        items = await entry.client.listBdefImplementationTypes(entityName, { signal: exec.signal });
                    }
                    catch (error) {
                        const status = error.status;
                        if (status === 422) {
                            throw new Error(`adt_object_types: bdefImplementationTypes for '${entityName ?? '(global)'}' was rejected by the backend (HTTP 422): ` +
                                `${error instanceof Error ? error.message : String(error)} — pass a CDS view entity suitable for creating a behavior definition (e.g. I_SALESORDERITEM)`);
                        }
                        throw error;
                    }
                    return {
                        bdefImplementationTypes: {
                            ...(entityName ? { entityName } : {}),
                            count: items.length,
                            items,
                        },
                    };
                }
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
                            behaviorDefinition: optStr(args.behaviorDefinition),
                            superClass: optStr(args.superClass),
                            template: optStr(args.template),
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