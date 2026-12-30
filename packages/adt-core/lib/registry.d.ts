import { AdtClient, type AdtDestination } from '@nefevcore/abap-adt-protocol';
import type { DestinationConfig, EffectiveConfig, PluginConfig } from './config.js';
import { BridgeManager, type BridgeLogger } from './bridge.js';
import { AdtPolicy } from './policy.js';
import { type HostProfile } from './hostprofile.js';
export interface RegistryDestination {
    config: AdtDestination;
    /** Free-text connection description from the config (for adt_list_destinations). */
    description?: string;
    /** `true` when backed by the in-process mock server. */
    mock: boolean;
    /**
     * Transport of this destination: `http` = direct ADT HTTP (ICM);
     * `bridge` = ADT-over-RFC via `SADT_REST_RFC_ENDPOINT` (managed in-process
     * bridge or an external bridge URL). Bridge destinations carry the FM
     * path's structural limits — see `capabilities`.
     */
    transport: 'http' | 'bridge';
    /**
     * Transport capability gates (docs/rfc-bridge-destination-plan.md §4.6).
     * `http` destinations keep everything enabled; `bridge` destinations start
     * with activation and debugger disabled (the FM path has no HTTP session:
     * activation would be a silent no-op, debugger sessions cannot exist).
     */
    capabilities: {
        activate: boolean;
        debugger: boolean;
        asyncRuns: boolean | 'unknown';
    };
    client: AdtClient;
    /** Effective permission policy of THIS destination (global defaults overlaid
     *  with the destination's `policy:` block); swapped by reload(). */
    policy: AdtPolicy;
    /** Cached last ping result. */
    status?: {
        ok: boolean;
        detail?: string;
        checkedAt?: string;
    };
}
/**
 * Destination table as one caller context sees it: the shared global registry
 * overlaid with the caller's workspace file
 * (`<cwd>/.dsh-abap-adt/destinations.yaml`). The plugin's preset mount is
 * standing (shared by every session on the preset), so per-workspace state
 * resolves at tool-call time through the session cwd, never on the registry
 * itself.
 */
interface RegistryView {
    destinations: Map<string, RegistryDestination>;
    /** Destination used when a tool call omits `destination` (workspace-aware). */
    defaultName: string;
    /** Workspace config file that contributed to this view, when one exists. */
    workspaceFile?: string;
}
/** Async password resolution seam (see config.ts resolvePassword). */
type CredentialResolver = (ref: string) => Promise<string | undefined>;
/**
 * Owns the configured destinations and their live ADT clients. Also starts
 * the in-process mock ADT server when `demo` is enabled, so the whole tool
 * family works out of the box without any SAP system.
 */
export declare class AdtRegistry {
    private readonly credentialResolver?;
    readonly destinations: Map<string, RegistryDestination>;
    /** Effective permission policy (config > SAP_* env > defaults); swapped by reload(). */
    policy: AdtPolicy;
    /** Destination used when a tool call omits `destination`. */
    defaultName: string;
    private mockServer?;
    private mockPort?;
    /** Top-level policy inputs (global defaults for every destination). */
    private globalPolicyInputs;
    /**
     * Workspace file store (mtime-cached, per-tool-call layer). Fixed at
     * construction from the host profile: it decides the config DIRECTORY and
     * the voice of the file's self-documenting comments.
     */
    private readonly workspace;
    /** Client reuse for workspace-layer destinations, keyed by full config. */
    private readonly clientCache;
    /** Host profile this registry was created with (storage authority). */
    private readonly hostProfile?;
    /** Managed in-process bridges (open-rfc), one listener per destination. */
    private readonly bridges;
    private constructor();
    /**
     * The workspace config directory destinations are stored in on this host
     * (`<cwd>/<dir>/destinations.yaml`): host-declared via
     * `HostProfile.workspaceConfigDir`, default '.dsh-abap-adt'.
     */
    get workspaceConfigDir(): string;
    /** Accepts the fully-resolved config from `resolveEffectiveConfig`. */
    static create(config: EffectiveConfig, options?: {
        credentialResolver?: CredentialResolver;
        hostProfile?: HostProfile;
        bridgeManager?: BridgeManager;
        bridgeLogger?: BridgeLogger;
    }): Promise<AdtRegistry>;
    /**
     * Re-apply a resolved config in place (settings hot reload): swaps the
     * policy, rebuilds the destination table, and restarts the mock server
     * only when its flags actually changed. Object identity is stable, so
     * every tool holding this registry sees the new state.
     */
    reload(config: EffectiveConfig): Promise<void>;
    private startMock;
    private add;
    /**
     * Materialize a RegistryDestination from a destination config overlaid on
     * the given policy inputs. The password resolves PER CALL through the
     * credential layers (config > DSH credential store/.env > process env — see
     * resolvePassword), so an edited `~/.dsh/.credentials.yaml` reaches the next
     * tool call without a restart. When `useCache` is set (workspace-layer
     * destinations) the entry — including its AdtClient, so CSRF tokens and
     * session cookies survive across calls — is reused while the resolved
     * config is unchanged.
     */
    private buildEntry;
    /**
     * Compose the destination view for one caller: global destinations with the
     * workspace file layered on top (nearest wins — same-name entries replace,
     * new names append, `defaultDestination` and top-level policy keys
     * override). `cwd` is the session workspace directory; omit it to see the
     * shared global state (tests, startup logs). Async because workspace
     * entries resolve their password through the credential service per call.
     */
    viewFor(cwd?: string): Promise<RegistryView>;
    /**
     * Get a client by destination name (workspace-aware); empty/undefined uses
     * the workspace's default. Pass the session cwd so workspace-file
     * destinations participate.
     */
    require(name?: string, cwd?: string): Promise<RegistryDestination>;
    /** Probe every destination of a view (workspace-aware); updates cached status. */
    pingAll(signal?: AbortSignal, cwd?: string): Promise<Array<{
        name: string;
        description?: string;
        mock: boolean;
        transport: 'http' | 'bridge';
        activate: boolean;
        ok: boolean;
        detail: string;
    }>>;
    /**
     * Ping a destination config that is not yet saved anywhere (pre-save
     * verification for `adt_create_destination`): builds a transient entry
     * with the same password resolution as a live one. Policy inputs do not
     * affect reachability, so the global defaults apply.
     */
    pingUnsaved(dest: DestinationConfig, signal?: AbortSignal): Promise<{
        ok: boolean;
        status?: number;
        detail?: string;
    }>;
    /**
     * Call a WHITELISTED wrapper function module (ZADT_RFC_TOOLS dynpro/CUA
     * toolkit) on an already-built bridge destination. Arbitrary FMs are
     * refused by the BridgeManager whitelist.
     */
    callRfcFm(destinationName: string, fmName: string, params: Record<string, unknown>, cwd?: string): Promise<Record<string, unknown>>;
    /** Snapshot for the `adt_permissions` tool: global defaults + per destination (workspace-aware). */
    describePolicies(cwd?: string): Promise<{
        global: ReturnType<AdtPolicy['describe']>;
        perDestination: Record<string, ReturnType<AdtPolicy['describe']>>;
    }>;
    /**
     * Create or update a destination in the workspace config file of `cwd`
     * (used by `adt_create_destination`). Refuses to replace a same-name entry
     * unless `overwrite` is set; `setDefault` also writes `defaultDestination`.
     * The written layer is validated before the atomic tmp+rename write, and
     * the workspace cache is refreshed so the very next view reflects it.
     * Location and comment voice follow the registry's host profile (set at
     * create — the storage authority), NOT the caller's per-call detection.
     */
    saveWorkspaceDestination(cwd: string, dest: DestinationConfig, options?: {
        setDefault?: boolean;
        overwrite?: boolean;
    }): {
        path: string;
        created: boolean;
        layer: Partial<PluginConfig>;
    };
    dispose(): Promise<void>;
}
export {};
//# sourceMappingURL=registry.d.ts.map