import { runAllProjectChecks } from "./checker";
import { getSettings } from "./db";

declare global {
  var __siteopsScheduler:
    | {
        timer: ReturnType<typeof setInterval> | null;
        intervalMs: number;
        running: boolean;
      }
    | undefined;
}

export function syncScheduler(): void {
  const settings = getSettings();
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
