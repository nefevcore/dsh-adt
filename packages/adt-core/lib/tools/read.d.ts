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
/** One entity of a RAP behavior definition (F9 BO structure). */
export interface BoEntity {
    entity: string;
    alias?: string;
    operations: string[];
}
/** One GUI status of a classic CUA interface (RSMPE_STAT). */
export interface CuaStatus {
    code: string;
    modal: string;
    buttonCode: string;
    actCode: string;
    pfkCode: string;
    ctxCode: string;
}
/** One GUI title of a classic CUA interface (RSMPE_TITT). */
export interface CuaTitle {
    code: string;
    text: string;
}
/** One GUI function of a classic CUA interface (RSMPE_FUNT). */
export interface CuaFunction {
    code: string;
    type: string;
    textNo: string;
    iconId: string;
    funText: string;
    infoText: string;
    iconText: string;
}
/** One menu entry of a classic CUA interface (RSMPE_MNLT). */
export interface CuaMenu {
    code: string;
    text: string;
    textType: string;
}
/**
 * Parse the pipe-delimited rows the Z_ADT_CUA_READ wrapper FM returns
 * (RS_CUA_INTERNAL_FETCH) into structured CUA objects.
 */
export declare function parseCuaTables(raw: Record<string, unknown>): {
    statuses: CuaStatus[];
    titles: CuaTitle[];
    functions: CuaFunction[];
    menus: CuaMenu[];
    messages: string[];
};
/** One node of the CDS dependency graph (F2, SQLDependencyModel v3 elementInfo tree). */
export interface CdsDependencyNode {
    name: string;
    type: string;
    uri: string;
    relation: string;
    entityName: string;
    nodeName: string;
    dbExists: string;
    acState: string;
    hasDcl: string;
    /** 0 = the view itself, 1 = directly used entity, 2 = transitive … */
    depth: number;
    properties: Record<string, string>;
}
/**
 * Parse the elementInfo-tree XML the dependency graph endpoint returns
 * (`/ddic/ddl/dependencies/graphdata`, SQLDependencyModel v3): a nested
 * `elementInfo` tree where each node carries adtcore:name/type/uri plus an
 * `abapsource:properties` block (TYPE, RELATION, ENTITY_NAME, NODE_NAME,
 * DB_EXISTS, AC_STATE, HAS_DCL).
 */
export declare function parseCdsDependencies(xml: string): {
    nodes: CdsDependencyNode[];
    directCount: number;
    root?: string;
};
/**
 * Local BO structure of a BDEF source (F9 fallback/implementation):
 * `define behavior for <Entity> [alias <Alias>]` blocks and their enabled
 * standard operations (create/update/delete/read/lock/authorization).
 */
export declare function boStructureOf(source: string): BoEntity[];
export declare function readTools(deps: ToolDeps, ctx?: ToolHost): import("../tooldef.js").DefinedTool[];
//# sourceMappingURL=read.d.ts.map