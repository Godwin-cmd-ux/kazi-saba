import type { ConnectivityState, SyncClient } from "./sync/client.js";

export type { ConnectivityState };

export type ConnectivityListener = (state: ConnectivityState, previous: ConnectivityState) => void;

export type ConnectivityOptions = {
  client: Pick<SyncClient, "health">;
  intervalMs?: number;
  /** Probe fails rather than hangs; the client applies its own timeout too. */
  probeTimeoutMs?: number;
};

/**
 * Detects actual backend availability, not just navigator.onLine. A computer
 * can have internet access while the KAZI SABA backend is unreachable; both
 * cases must switch the application into offline mode.
 */
export class ConnectivityMonitor {
  private readonly client: Pick<SyncClient, "health">;
  private readonly intervalMs: number;
  private readonly probeTimeoutMs: number;
  private timer: NodeJS.Timeout | null = null;
  private listeners = new Set<ConnectivityListener>();
  private current: ConnectivityState = "offline";
  private probing: Promise<ConnectivityState> | null = null;

  constructor(options: ConnectivityOptions) {
    this.client = options.client;
    this.intervalMs = options.intervalMs ?? 15_000;
    this.probeTimeoutMs = options.probeTimeoutMs ?? 20_000;
  }

  get state(): ConnectivityState {
    return this.current;
  }

  get isOnline(): boolean {
    return this.current === "online";
  }

  subscribe(listener: ConnectivityListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setState(next: ConnectivityState): void {
    if (next === this.current) return;
    const previous = this.current;
    this.current = next;
    for (const listener of this.listeners) {
      try {
        listener(next, previous);
      } catch {
        // A faulty listener must never break connectivity detection.
      }
    }
  }

  async probe(): Promise<ConnectivityState> {
    if (this.probing) return this.probing;
    this.probing = (async () => {
      let timer: NodeJS.Timeout | null = null;
      const timeout = new Promise<ConnectivityState>((resolve) => {
        timer = setTimeout(() => resolve("offline"), this.probeTimeoutMs);
        timer.unref?.();
      });
      const state = await Promise.race([this.client.health(), timeout]).catch(
        () => "offline" as ConnectivityState,
      );
      if (timer) clearTimeout(timer);
      this.setState(state);
      return state;
    })();
    try {
      return await this.probing;
    } finally {
      this.probing = null;
    }
  }

  start(): void {
    if (this.timer) return;
    void this.probe();
    this.timer = setInterval(() => void this.probe(), this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
