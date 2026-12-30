/**
 * adt_read_object — read an object's source and metadata. `startLine` /
 * `endLine` (1-based, inclusive) window the source so huge objects can be
 * read in slices; the response always carries `totalLines` for paging.
 * Full reads (no window) up to a size cap replay as a line-numbered read
 * card; windowed reads render inline.
 *
 * By default the FULL source is also kept as a LOCAL SNAPSHOT
 * (`.adt-snapshots/<destination>/…`, sandbox-aware) with the server content
 * hash in a sidecar — the base of the conflict-checked edit/push flow
 * (adt_edit_object matches against this snapshot; adt_push_object uploads a
 * locally edited copy after verifying the server still matches).
 */
import { type ToolHost } from '../tooldef.js';
import { type ToolDeps } from './common.js';
/** One symbol of a local source outline (D4). */
export interface OutlineSymbol {
    name: string;
    kind: string;
    line: number;
    level: number;
}
/**
 * Local source outline (D4 fallback): declaration statements with 1-based
 * line numbers. Handles chained `DATA:`/`TYPES:` lists (one symbol per item)
 * and inline `DATA(lv_x)` declarations; `BEGIN OF`/`END OF` components are
 * skipped (the structure itself is the symbol).
 */
export declare function outlineOf(source: string): OutlineSymbol[];
export declare function readTools(deps: ToolDeps, ctx?: ToolHost): import("../tooldef.js").DefinedTool[];
//# sourceMappingURL=read.d.ts.map