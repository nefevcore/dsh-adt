/**
 * adt_atc_exemption — the ATC exemption governance workflow, mirroring the
 * official ADT MCP toolset (abap_atc_exemption_request + list_approvers) in
 * this family's consolidated style. Actions:
 *
 *   - findings:  the WORKLIST form of a stored run — the finding shape that
 *                carries quickfixInfo (= the exemption markerId) + checksum
 *   - proposal:  the prefilled exemption request for one markerId (read-only)
 *   - approvers: candidate approvers (the system users feed)
 *   - reasons:   exemption reasons from ATC customizing (incl. mandatory
 *                justification flags)
 *   - submit:    POST the (amended) proposal — a REQUEST a human approves,
 *                same governance tier as creating a transport request; needs
 *                `confirm: true` so it can never happen as a side effect.
 */
import { defineTool } from '../tooldef.js';
import { sessionCwd, DESTINATION_PARAM, destinationOf, isAdtServiceUnavailable, optStr, text, } from './common.js';
export function atcExemptionTools(deps) {
    const { registry } = deps;
    return [
        defineTool({
            name: 'adt_atc_exemption',
            access: 'write',
            description: 'ATC exemption workflow (governance — an exemption is REQUESTED, a human approves it). ' +
                'action=findings + `runId`: the run\'s worklist findings with their quickfixInfo (= markerId) and checksum. ' +
                'action=proposal + `markerId`: the prefilled exemption request (finding, package, proposed approver, reason, restrictions) — read-only. ' +
                'action=approvers: candidate approvers (system users feed). action=reasons: valid exemption reasons + mandatory-justification flags. ' +
                'action=submit + `markerId` + `justification` (+ approver/reason/notify): POST the amended proposal — ' +
                'requires confirm:true; the release/exemption APPROVAL itself stays a human decision outside this tool family.',
            parameters: {
                action: {
                    type: 'string',
                    enum: ['findings', 'proposal', 'approvers', 'reasons', 'submit'],
                    required: true,
                    description: 'Which exemption step to run.',
                },
                runId: {
                    type: 'string',
                    description: 'findings: the stored run\'s display id (from adt_atc_runs).',
                },
                markerId: {
                    type: 'string',
                    description: 'proposal/submit: the finding\'s quickfixInfo (from action=findings).',
                },
                approver: { type: 'string', description: 'submit: approver user name (from action=approvers).' },
                reason: { type: 'string', description: 'submit: reason code (from action=reasons; often FPOS or OTHR).' },
                justification: { type: 'string', description: 'submit: free-text justification (mandatory on most systems).' },
                notify: {
                    type: 'string',
                    enum: ['never', 'on_rejection', 'always'],
                    description: 'submit: notify the approver (backend default when omitted).',
                },
                confirm: {
                    type: 'boolean',
                    description: 'submit: must be explicitly true — the request is visible to the approver.',
                },
                ...DESTINATION_PARAM,
            },
            output: {
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        action: { type: 'string', required: true },
                        findings: {
                            type: 'array',
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    markerId: { type: 'string' },
                                    checksum: { type: 'string' },
                                    checkId: { type: 'string' },
                                    checkTitle: { type: 'string' },
                                    priority: { type: 'string' },
                                    objectName: { type: 'string' },
                                    objectType: { type: 'string' },
                                    message: { type: 'string' },
                                },
                            },
                        },
                        proposal: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                finding: {
                                    type: 'object',
                                    additionalProperties: false,
                                    properties: {
                                        checkId: { type: 'string' },
                                        checkTitle: { type: 'string' },
                                        priority: { type: 'string' },
                                        checksum: { type: 'string' },
                                        quickfixInfo: { type: 'string' },
                                    },
                                },
                                package: { type: 'string' },
                                approver: { type: 'string' },
                                reason: { type: 'string' },
                                restriction: {
                                    type: 'object',
                                    additionalProperties: false,
                                    properties: {
                                        thisFindingEnabled: { type: 'boolean' },
                                        rangeOfFindingsEnabled: { type: 'boolean' },
                                        restrictByObject: { type: 'string' },
                                        restrictByPackage: { type: 'string' },
                                        restrictByCheck: { type: 'string' },
                                    },
                                },
                            },
                        },
                        approvers: {
                            type: 'array',
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    name: { type: 'string', required: true },
                                    title: { type: 'string' },
                                },
                            },
                        },
                        reasons: {
                            type: 'array',
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    id: { type: 'string' },
                                    title: { type: 'string' },
                                    justificationMandatory: { type: 'boolean' },
                                },
                            },
                        },
                        submitted: { type: 'boolean' },
                        severity: { type: 'string' },
                        message: { type: 'string' },
                    },
                },
                render: (_args, value) => {
                    const lines = [`ATC exemption (${value.action})`];
                    if (value.findings !== undefined) {
                        lines.push(`worklist findings: ${value.findings.length}`);
                        for (const f of value.findings) {
                            lines.push(`- [${f.priority ?? '?'}] ${f.checkTitle ?? f.checkId ?? '?'} on ${f.objectName ?? '?'}${f.message ? ` — ${f.message}` : ''}`);
                            lines.push(`  markerId: ${f.markerId ?? '?'}`);
                        }
                    }
                    if (value.proposal !== undefined) {
                        const p = value.proposal;
                        lines.push(`finding: ${p.finding?.checkTitle ?? p.finding?.checkId ?? '?'}` +
                            `${p.finding?.priority ? ` (${p.finding.priority})` : ''}`, `package: ${p.package ?? '?'}`, `proposed approver: ${p.approver ?? '(none yet — see action=approvers)'}`, `reason: ${p.reason ?? '(see action=reasons)'}`);
                        if (p.restriction) {
                            lines.push(`restriction: thisFinding=${p.restriction.thisFindingEnabled ?? '?'} range=${p.restriction.rangeOfFindingsEnabled ?? '?'}`);
                        }
                    }
                    if (value.approvers !== undefined) {
                        lines.push(`approver candidates: ${value.approvers.length}`);
                        for (const a of value.approvers.slice(0, 50))
                            lines.push(`- ${a.name}${a.title ? ` — ${a.title}` : ''}`);
                        if (value.approvers.length > 50)
                            lines.push(`… and ${value.approvers.length - 50} more`);
                    }
                    if (value.reasons !== undefined) {
                        lines.push(`exemption reasons: ${value.reasons.length}`);
                        for (const r of value.reasons) {
                            lines.push(`- ${r.id ?? '?'}${r.title ? ` — ${r.title}` : ''}${r.justificationMandatory ? ' (justification mandatory)' : ''}`);
                        }
                    }
                    if (value.submitted !== undefined) {
                        lines.push(`submit: ${value.submitted ? 'REQUESTED' : 'REJECTED'}${value.severity ? ` [${value.severity}]` : ''}`);
                        if (value.message)
                            lines.push(`message: ${value.message}`);
                    }
                    return text(lines.join('\n'));
                },
            },
            isConcurrencySafe: () => true,
            execute: async (args, exec) => {
                const entry = await registry.require(destinationOf(args), sessionCwd(exec));
                const action = optStr(args.action) ?? 'findings';
                const unavailable = (step) => new Error(`The ATC exemption service is not available on destination '${entry.config.name}' (HTTP step '${step}' failed) — ` +
                    'this backend does not expose /atc/exemptions. Document the finding for a manual exemption via SATC/ATC instead.');
                try {
                    if (action === 'findings') {
                        const runId = optStr(args.runId)?.trim();
                        if (!runId)
                            throw new Error('adt_atc_exemption: action=findings needs runId (a display id from adt_atc_runs)');
                        const findings = await entry.client.getAtcWorklist(runId, { signal: exec.signal });
                        return {
                            action,
                            findings: findings.map((f) => ({
                                markerId: f.quickfixInfo,
                                checksum: f.checksum,
                                checkId: f.checkId,
                                checkTitle: f.checkTitle,
                                priority: f.priority,
                                objectName: f.objectName,
                                objectType: f.objectType,
                                message: f.message,
                            })),
                        };
                    }
                    if (action === 'approvers') {
                        const candidates = await entry.client.listAtcApproverCandidates({ signal: exec.signal });
                        return {
                            action,
                            approvers: candidates.map((c) => ({ name: c.name, title: c.title })),
                        };
                    }
                    if (action === 'reasons') {
                        const customizing = await entry.client.getAtcCustomizing({ signal: exec.signal });
                        return {
                            action,
                            reasons: customizing.reasons.map((r) => ({
                                id: r.id,
                                title: r.title,
                                justificationMandatory: r.justificationMandatory || undefined,
                            })),
                        };
                    }
                    // proposal / submit — both need a markerId
                    const markerId = optStr(args.markerId)?.trim();
                    if (!markerId)
                        throw new Error('adt_atc_exemption: this action needs markerId (from action=findings)');
                    const proposal = await entry.client.getAtcExemptionProposal(markerId, { signal: exec.signal });
                    if (action === 'proposal') {
                        return {
                            action,
                            proposal: {
                                finding: proposal.finding,
                                package: proposal.package,
                                approver: proposal.approver,
                                reason: proposal.reason,
                                restriction: proposal.restriction,
                            },
                        };
                    }
                    // submit
                    if (args.confirm !== true) {
                        throw new Error('adt_atc_exemption: submit needs confirm:true — the request becomes visible to the approver. ' +
                            'Run action=proposal + action=approvers first and agree the justification with the user.');
                    }
                    const justification = optStr(args.justification)?.trim();
                    if (!justification) {
                        throw new Error('adt_atc_exemption: submit needs a justification (mandatory on most systems)');
                    }
                    const status = await entry.client.submitAtcExemption(markerId, proposal.raw, {
                        approver: optStr(args.approver),
                        reason: optStr(args.reason),
                        justification,
                        notify: optStr(args.notify),
                        signal: exec.signal,
                    });
                    const failed = status.severity === 'E' || status.severity === 'A';
                    return {
                        action,
                        submitted: !failed,
                        severity: status.severity,
                        message: status.message,
                    };
                }
                catch (error) {
                    if (isAdtServiceUnavailable(error))
                        throw unavailable(action);
                    throw error;
                }
            },
        }),
    ];
}
//# sourceMappingURL=atc_exemption.js.map