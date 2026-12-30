/**
 * In-process ADT-over-RFC bridge (managed mode).
 *
 * Maps local HTTP requests onto the standard function module
 * `SADT_REST_RFC_ENDPOINT` — the exact transport Eclipse ADT uses when only
 * the SAProuter NI route (DIAG/RFC) reaches the system. One HTTP request
 * becomes one RFC call: method/URI/version into `SADT_REST_REQUEST`,
 * the response (status line / headers / body) back into an HTTP response.
 *
 * HTTP↔RFC mapping ported from the MIT-licensed Python reference
 * `adt-rfc-bridge/adt_rfc_bridge.py` (SAProuter-only transport port of the
 * ADT REST surface); the RFC layer is `open-rfc` (pure JS, zero native
 * dependencies — see docs/rfc-bridge-destination-plan.md §9).
 *
 * Known transport limits (identical to the Python bridge, they are FM
 * semantics, not implementation details): every call is an independent ADT
 * session, so CSRF is synthesized and activation is a silent no-op — the
 * capability gates live in registry.ts / transport.ts.
 */
import type { BridgeConfig } from './config.js';
/** What the minimal RFC client surface the bridge needs looks like. */
export interface RfcClientLike {
    open(callback: (error?: Error) => void): void;
    ping(): Promise<void>;
    call(fmName: string, params: Record<string, unknown>): Promise<Record<string, unknown>>;
    close(): Promise<void>;
}
/** Seam so tests inject a fake RFC layer (the default lazily imports open-rfc). */
export type RfcClientFactory = (params: Record<string, string>, options: RfcClientOptions) => RfcClientLike;
/** Client options the default factory passes to open-rfc. */
export interface RfcClientOptions {
    /** Fixed listener port (debug); 0 = random. */
    port: number;
    /** Idle RFC disconnect in minutes; 0 = never. */
    idleTimeoutMinutes: number;
}
export interface BridgeHandle {
    name: string;
    url: string;
    port: number;
}
/** Connection parameters for one destination's RFC layer. */
export interface BridgeConnParams {
    ashost: string;
    sysnr: string;
    client: string;
    user: string;
    passwd: string;
    lang: string;
}
export type BridgeLogger = (level: 'info' | 'warn' | 'error', message: string) => void;
/**
 * Hosts the managed bridges: one loopback HTTP listener per bridge
 * destination, each mapping requests onto `SADT_REST_RFC_ENDPOINT` over a
 * lazily-opened RFC connection. No child processes — everything lives in the
 * plugin process, so teardown is plain `stop()`/`dispose()`.
 */
export declare class BridgeManager {
    private readonly slots;
    private readonly logger?;
    private readonly clientFactory;
    constructor(options?: {
        logger?: BridgeLogger;
        clientFactory?: RfcClientFactory;
    });
    /**
     * Return the (reused) bridge handle for a destination, creating the
     * listener when absent or when the connection identity changed. The RFC
     * connection itself opens lazily on the first request.
     */
    ensure(name: string, bridge: BridgeConfig, conn: BridgeConnParams): Promise<BridgeHandle>;
    private startListener;
    /** One HTTP request → SADT_REST_RFC_ENDPOINT → one HTTP response. */
    private handleRequest;
    /** Lazily open (and on failure, drop) the RFC connection of a slot. */
    private clientOf;
    private armIdleTimer;
    status(name: string): BridgeHandle | undefined;
    /** Stop one destination's listener and RFC connection. */
    stop(name: string): Promise<void>;
    /** Stop everything whose name is NOT in `keep` (reload pruning). */
    prune(keep: ReadonlySet<string>): Promise<void>;
    dispose(): Promise<void>;
}
/** Locked dependency version (see M0 spike: open-rfc 0.2.5). */
export declare const openRfcVersion = "0.2.5";
/** Preload open-rfc (idempotent); throws a loadable, actionable error. */
export declare function preloadOpenRfc(): Promise<void>;
//# sourceMappingURL=bridge.d.ts.map