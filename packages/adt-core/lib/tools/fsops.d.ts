import { type ToolDeps } from './common.js';
import type { RoutableTool } from './crud.js';
/**
 * Convert dynpro field specs to the wrapper FM's pipe rows
 * (`line|column|name|type|length|text|pushFcode`). Accepts either the pipe string
 * itself or `{line, column, name, type, length, text, pushFcode}` objects.
 */
export declare function dynproFieldLines(input: unknown): string[];
export declare function fsOpsTools(deps: ToolDeps, tools: Map<string, RoutableTool>): import("../tooldef.js").DefinedTool[];
//# sourceMappingURL=fsops.d.ts.map