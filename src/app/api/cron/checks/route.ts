import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sendPendingAlerts } from "@/lib/alerts";
import { runAllProjectChecks } from "@/lib/checker";
import { getSettings } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Stop starting checks after this long, so a run finishes within its 60s limit in vercel.json.
// Projects that are left over stay due and are checked first next time.
const START_WINDOW_MS = 25_000;

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(
    digest(request.headers.get("authorization") ?? ""),
    digest(`Bearer ${secret}`)
  );
}

/** Runs due health checks for hosts without a background scheduler, such as Vercel. */
export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getSettings();
  if (!settings.auto_check_enabled) {
    return NextResponse.json({
      ok: true,
      checked: 0,
      skipped: "Background Auto-Checks is off in Settings",
    });
  }

  // Schedulers don't fire at exact times: without some slack, a call that comes slightly
  // early would skip every project until the next one.
  const intervalMs = settings.check_interval_minutes * 60_000;
  const slackMs = Math.max(60_000, intervalMs * 0.05);
  const now = Date.now();
  const outcome = await runAllProjectChecks(undefined, {
    dueBefore: new Date(now - intervalMs + slackMs).toISOString(),
    startUntil: now + START_WINDOW_MS,
  });

  const alerts = await sendPendingAlerts();

  return NextResponse.json({
    ok: true,
    checked: outcome.checked,
    failed: outcome.errors.length,
    remaining: outcome.remaining,
    alertsSent: alerts.sent,
    alertError: alerts.error,
  });
}
