import { nextMidnightEat } from "@/lib/system/backup-clock";

type SchedulerState = {
  started: boolean;
  timer?: NodeJS.Timeout;
  kickoff?: NodeJS.Timeout;
  watchdog?: NodeJS.Timeout;
};

const globalState = globalThis as typeof globalThis & {
  __ksBackupScheduler?: SchedulerState;
};
const state = (globalState.__ksBackupScheduler ??= { started: false });

const KICKOFF_DELAY_MS = 60 * 1000;
const WATCHDOG_INTERVAL_MS = 15 * 60 * 1000;

function baseUrl(): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  return `http://127.0.0.1:${process.env.PORT ?? 3000}`;
}

async function triggerDailyBackup(): Promise<void> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return;
  try {
    const response = await fetch(`${baseUrl()}/api/system/backup/cron?mode=daily`, {
      method: "POST",
      headers: { "x-cron-secret": secret },
      cache: "no-store",
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(`[backup] daily trigger failed (${response.status}) ${detail}`);
    }
  } catch (error) {
    console.error("[backup] daily trigger error", error);
  }
}

function scheduleNext(): void {
  const delay = Math.max(1000, nextMidnightEat().getTime() - Date.now());
  state.timer = setTimeout(() => {
    void triggerDailyBackup().finally(scheduleNext);
  }, delay);
  state.timer.unref?.();
}

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.NODE_ENV !== "production") return;
  if (process.env.BACKUPS_AUTO === "false") return;
  if (state.started) return;

  state.started = true;
  scheduleNext();
  state.kickoff = setTimeout(() => void triggerDailyBackup(), KICKOFF_DELAY_MS);
  state.kickoff.unref?.();
  state.watchdog = setInterval(() => void triggerDailyBackup(), WATCHDOG_INTERVAL_MS);
  state.watchdog.unref?.();
}
