import { type ToolDeps } from './common.js';
/** Apply quickfix deltas (line/col ranges, 1-based, inclusive) to a source. */
export declare function applyQuickfixDeltas(source: string, deltas: ReadonlyArray<{
    start?: string;
    end?: string;
    content: string;
}>): {
    source: string;
    applied: number;
    skipped: string[];
};
export declare function quickfixTools(deps: ToolDeps): import("../tooldef.js").DefinedTool[];
//# sourceMappingURL=quickfix.d.ts.map