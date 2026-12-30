/**
 * ABAP Workbench bridge.
 *
 * The Workbench page is a profile-level bundle. This preset adapter attaches
 * the session's LIVE ADT stack to it:
 *
 *   - provider: system reads / searches / package listings / active-vs-saved
 *     comparisons execute through `registry.require(...)`, exactly like the
 *     tools (same destinations, policy, credentials, workspace view);
 *   - capture: every `adt_object_write|edit|delete` is bracketed by a
 *     source read, so the Workbench can show the exact before/after diff the
 *     edit produced. `adt_object_read` records the opened system source.
 *
 * Everything here is best-effort and isolated from the tool result: a failed
 * capture never changes what the agent sees. The whole integration is a no-op
 * when the Workbench bundle is not installed (`ctx.get('abapWorkbench')`
 * returns undefined), so the toolset keeps working without the UI.
 */
import type { Context } from '@deepseek-ai/cordis';
import { type AdtRegistry } from '@nefevcore/abap-adt-core';
interface Logger {
    debug?(message: string, ...args: unknown[]): void;
    info?(message: string, ...args: unknown[]): void;
    warn?(message: string, ...args: unknown[]): void;
    error?(message: string, ...args: unknown[]): void;
}
/**
 * Line diff with an honest empty-file representation. `diffLines('', x)` would
 * treat the empty string as one empty line and report a phantom deletion, so
 * creation and deletion are rendered as pure add/remove hunks.
 */
export declare function buildSourceDiff(before: string, after: string): {
    unified: string;
    added: number;
    removed: number;
};
/** The Workbench bridge instance for one `abap-adt` plugin mount. */
export interface WorkbenchIntegration {
    readonly enabled: boolean;
    wrap<T>(toolName: string, args: Record<string, unknown>, exec: unknown, run: () => Promise<T>): Promise<T>;
    dispose(): void;
}
export declare function createWorkbenchIntegration(options: {
    ctx: Context;
    registry: AdtRegistry;
    logger?: Logger;
}): WorkbenchIntegration;
export {};
//# sourceMappingURL=workbench.d.ts.map