import { defineTool } from '../tooldef.js';
import { workspaceConfigLocationLabel } from '../hostprofile.js';
import { sessionCwd, DESTINATION_PARAM, destinationOf, text } from './common.js';
export function systemTools(deps) {
    const { registry } = deps;
    return [
        defineTool({
            name: 'adt_list_destinations',
            access: 'read',
            description: 'List the configured ABAP ADT destinations and their connectivity status. ' +
                'Use this first to discover which SAP systems are available and reachable. ' +
                'Destinations come from the session workspace file ' +
                `(${workspaceConfigLocationLabel(registry.workspaceConfigDir)}) layered over the global config.`,
            parameters: {},
            output: {
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        destinations: {
                            type: 'array',
                            required: true,
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    name: { type: 'string', required: true },
                                    description: {
                                        type: 'string',
                                        description: 'Free-text connection description from the config — what this system is for.',
                                    },
                                    mock: { type: 'boolean', required: true },
                                    transport: {
                                        type: 'string',
                                        required: true,
                                        description: "'http' = direct ADT HTTP (ICM); 'bridge' = ADT-over-RFC (SAProuter-only systems).",
                                    },
                                    activate: {
                                        type: 'boolean',
                                        required: true,
                                        description: 'Whether activation is possible on this transport (bridge: false — saved as inactive; activate via an http destination).',
                                    },
                                    ok: { type: 'boolean', required: true },
                                    detail: { type: 'string', required: true },
                                },
                            },
                        },
                    },
                },
                render: (_args, value) => text(value.destinations
                    .map((d) => `- ${d.name}${d.mock ? ' (mock)' : ''}: ${d.ok ? 'reachable' : 'UNREACHABLE'} — ${d.detail}` +
                    (d.transport === 'bridge' ? ' [transport: bridge — no activate/debugger]' : '') +
                    (d.description ? `\n    ${d.description}` : ''))
                    .join('\n')),
            },
            isConcurrencySafe: () => true,
            execute: async (_args, exec) => {
                const results = await registry.pingAll(exec.signal, sessionCwd(exec));
                return { destinations: results };
            },
        }),
        defineTool({
            name: 'adt_system_info',
            access: 'read',
            description: 'Read system information of an ADT destination: SAP system id, release, ABAP Cloud status, feature flags and advertised services.',
            parameters: {
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        destination: { type: 'string', required: true },
                        systemId: { type: 'string', required: true },
                        release: { type: 'string', required: true },
                        abapCloud: { type: 'boolean', required: true },
                        serviceCount: { type: 'integer', required: true },
                        features: { type: 'object', additionalProperties: true },
                        userName: { type: 'string' },
                        client: { type: 'string' },
                        language: { type: 'string' },
                    },
                },
                render: (_args, value) => text([
                    `Destination: ${value.destination}`,
                    `System ID: ${value.systemId}`,
                    `Release: ${value.release}`,
                    `ABAP Cloud: ${value.abapCloud ? 'yes' : 'no'}`,
                    ...(value.client || value.userName
                        ? [`Session: client ${value.client ?? '?'}${value.userName ? `, user ${value.userName}` : ''}${value.language ? `, language ${value.language}` : ''}`]
                        : []),
                    `Advertised services: ${value.serviceCount}`,
                    ...(value.features ? Object.entries(value.features).map(([k, v]) => `  ${k}: ${v}`) : []),
                ].join('\n')),
            },
            isConcurrencySafe: () => true,
            execute: async (args, exec) => {
                const entry = await registry.require(destinationOf(args), sessionCwd(exec));
                const info = await entry.client.systemInfo({ signal: exec.signal });
                // Usage report 3: the backend endpoint does not always populate the
                // client — fall back to the DESTINATION's logged-on client so the
                // mandt context is always visible (client-dependent tables read
                // differently per client; one machine often holds 110+300 side by side).
                if (!info.client)
                    info.client = entry.config.client;
                return info;
            },
        }),
        defineTool({
            name: 'adt_ping',
            access: 'read',
            description: 'Probe an ADT destination: verifies reachability and authentication (uses the discovery service).',
            parameters: {
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        destination: { type: 'string', required: true },
                        ok: { type: 'boolean', required: true },
                        detail: { type: 'string', required: true },
                    },
                },
                render: (_args, value) => text(`${value.destination}: ${value.ok ? 'OK' : 'FAILED'} — ${value.detail}`),
            },
            isConcurrencySafe: () => true,
            execute: async (args, exec) => {
                const cwd = sessionCwd(exec);
                const name = destinationOf(args) ?? (await registry.viewFor(cwd)).defaultName;
                const entry = await registry.require(name, cwd);
                const status = await entry.client.ping({ signal: exec.signal });
                return { destination: name, ok: status.ok, detail: status.detail ?? '' };
            },
        }),
    ];
}
//# sourceMappingURL=system.js.map