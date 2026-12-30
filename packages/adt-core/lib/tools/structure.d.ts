import { type ToolDeps } from './common.js';
/** Render a parsed structure generically (kind-aware). */
export declare function renderStructure(data: {
    kind: string;
    name: string;
    description?: string;
    packageName?: string;
} & Record<string, unknown>): string[];
export declare function structureTools(deps: ToolDeps): import("../tooldef.js").DefinedTool[];
//# sourceMappingURL=structure.d.ts.map