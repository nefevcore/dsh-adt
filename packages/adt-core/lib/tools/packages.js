import { defineTool } from '../tooldef.js';
import { sessionCwd, DESTINATION_PARAM, destinationOf, text } from './common.js';
export function packageTools(deps) {
    const { registry } = deps;
    return [
        defineTool({
            name: 'adt_package_content',
            access: 'read',
            description: 'List the direct members (objects) of a development package (DEVC; SE80 package view), e.g. all classes, programs, interfaces and CDS views of ZPACK_DEMO. ' +
                'Use "$TMP" for local objects.',
            parameters: {
                packageName: {
                    type: 'string',
                    required: true,
                    description: 'Package name, e.g. ZPACK_DEMO or $TMP.',
                },
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        packageName: { type: 'string', required: true },
                        count: { type: 'integer', required: true },
                        objects: {
                            type: 'array',
                            required: true,
                            description: 'Compact member list (name + type); reference objects in other tools by name + type.',
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    name: { type: 'string', required: true },
                                    type: { type: 'string', required: true },
                                },
                            },
                        },
                    },
                },
                render: (_args, value) => text([
                    `Package ${value.packageName}: ${value.count} member(s)`,
                    ...value.objects.map((o) => `- ${o.name} (${o.type})`),
                ].join('\n')),
            },
            isConcurrencySafe: () => true,
            execute: async (args, exec) => {
                const entry = await registry.require(destinationOf(args), sessionCwd(exec));
                const refs = await entry.client.packageContent(String(args.packageName), { signal: exec.signal });
                return {
                    packageName: String(args.packageName),
                    count: refs.length,
                    // Compact by design: uri/category are derivable from name+type and
                    // only bloat the context for large packages.
                    objects: refs.map((r) => ({ name: r.name, type: r.type })),
                };
            },
        }),
    ];
}
//# sourceMappingURL=packages.js.map