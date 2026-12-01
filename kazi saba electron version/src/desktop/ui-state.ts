import type { ConnectivityStatus, DesktopSyncSnapshot } from "./types.js";

export type SyncModalState = {
  visible: boolean;
  /** Pending count when the modal opened; the denominator for progress. */
  baseline: number;
  completed: number;
  failed: number;
  phase: string;
  success: boolean;
  error: string | null;
};

export const closedModalState: SyncModalState = {
  visible: false,
  baseline: 0,
  completed: 0,
  failed: 0,
  phase: "idle",
  success: false,
  error: null,
};

export type SyncUiInput = DesktopSyncSnapshot & { connectivity: ConnectivityStatus };

/**
 * The modal appears ONLY when connectivity returns (offline → online) and
 * there is unsynchronized work. It reflects pending CREATE/UPDATE/DELETE
 * operations, progress, failures and the final success state.
 *
 * Pure so the behavior is testable without a browser or Electron.
 */
export function reduceSyncModal(
  state: SyncModalState,
  next: SyncUiInput,
  previousConnectivity: ConnectivityStatus | null,
): { state: SyncModalState; previousConnectivity: ConnectivityStatus } {
  const reconnected =
    previousConnectivity !== null &&
    previousConnectivity !== "online" &&
    next.connectivity === "online";
  const failed = Math.max(0, next.conflicts + next.rejected);

  if (!state.visible) {
    if (!reconnected || next.pending <= 0) {
      return { state, previousConnectivity: next.connectivity };
    }
    return {
      state: {
        visible: true,
        baseline: next.pending,
        completed: 0,
        failed,
        phase: next.phase,
        success: false,
        error: null,
      },
      previousConnectivity: next.connectivity,
    };
  }

  const completed = Math.max(0, Math.min(state.baseline, state.baseline - next.pending));
  const success = next.pending === 0 && next.phase === "complete";
  let error: string | null = null;

  if (success) {
    error = null;
  } else if (next.connectivity === "offline") {
    error = "Connection lost. Your changes are safe and will sync when the connection returns.";
  } else if (next.connectivity === "unauthenticated") {
    error = "Your session has expired. Sign in again to continue synchronizing.";
  } else if (next.connectivity === "unsupported") {
    error = "Cloud synchronization is not available on the configured server.";
  } else if (next.phase === "failed" || next.phase === "offline") {
    error = next.lastError ?? "Synchronization did not finish. Pending changes are preserved.";
  } else if (failed > 0) {
    error = "Some changes were not accepted by the server and are kept for review.";
  }

  return {
    state: {
      ...state,
      completed,
      failed,
      phase: next.phase,
      success,
      error,
    },
    previousConnectivity: next.connectivity,
  };
}

export function closeSyncModal(state: SyncModalState): SyncModalState {
  return { ...state, visible: false };
}

export function progressPercent(state: SyncModalState): number {
  if (state.success) return 100;
  if (state.baseline <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((state.completed / state.baseline) * 100)));
}

/** The specification requires a green dot online and a red dot otherwise. */
export function indicatorTone(connectivity: ConnectivityStatus): "online" | "offline" {
  return connectivity === "online" ? "online" : "offline";
}

export function connectivityLabel(connectivity: ConnectivityStatus): string {
  switch (connectivity) {
    case "online":
      return "Online";
    case "offline":
      return "Offline";
    case "unauthenticated":
      return "Sign in required";
    case "unsupported":
      return "Sync unavailable";
    default:
      return "Offline";
  }
}

export function syncHeadline(state: SyncModalState): string {
  if (state.success) return "Synchronization complete";
  if (state.error) return "Synchronization needs attention";
  if (state.phase === "downloading") return "Downloading the latest cloud data";
  return "Synchronizing with cloud database";
}

export function syncDescription(state: SyncModalState): string {
  if (state.success) return "All offline changes have been saved to the central database.";
  if (state.error) return state.error;
  if (state.phase === "downloading") {
    return "Your changes were uploaded. Refreshing the local snapshot with the latest records.";
  }
  return "Please wait while your offline changes are synchronized with the central database.";
}
