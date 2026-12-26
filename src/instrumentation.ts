export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  // Resume automatic health checks after a restart, without waiting for a visitor.
  // Not awaited: a slow database must not delay the server from accepting requests.
  const { syncScheduler } = await import("./lib/scheduler");
  void syncScheduler();
}
