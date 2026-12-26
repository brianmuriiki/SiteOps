import { sendPendingAlerts } from "./alerts";
import { runAllProjectChecks } from "./checker";
import { getSettings } from "./db";
import { isServerlessEnvironment } from "./paths";

declare global {
  var __siteopsScheduler:
    | {
        timer: ReturnType<typeof setInterval> | null;
        intervalMs: number;
        running: boolean;
      }
    | undefined;
}

export async function syncScheduler(): Promise<void> {
  // Serverless functions freeze between requests; background intervals don't run reliably there.
  if (isServerlessEnvironment()) {
    return;
  }

  let settings;
  try {
    settings = await getSettings();
  } catch {
    return;
  }
  if (!globalThis.__siteopsScheduler) {
    globalThis.__siteopsScheduler = { timer: null, intervalMs: 0, running: false };
  }
  const state = globalThis.__siteopsScheduler;

  if (!settings.auto_check_enabled) {
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
      state.intervalMs = 0;
    }
    return;
  }

  const targetMs = Math.max(1, settings.check_interval_minutes) * 60_000;
  if (state.timer && state.intervalMs === targetMs) {
    return;
  }
  if (state.timer) {
    clearInterval(state.timer);
  }
  state.intervalMs = targetMs;
  state.timer = setInterval(async () => {
    if (state.running) return;
    state.running = true;
    try {
      await runAllProjectChecks();
      await sendPendingAlerts();
    } catch {
      // background error swallowed cleanly
    } finally {
      state.running = false;
    }
  }, targetMs);

  // Do not prevent Node from exiting cleanly
  if (typeof state.timer.unref === "function") {
    state.timer.unref();
  }
}
