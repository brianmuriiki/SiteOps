import { dbAll, dbGet, dbRun, getSettings, listRenewals } from "./db";
import { formatShortDate } from "./format";
import { daysUntilDate, type AlertOutcome, type LastAlert } from "./types";

type AlertKind = "down" | "ssl" | "renewal";

interface Alert {
  /** Used as the email subject when it comes first */
  headline: string;
  detail: string;
  /** Records the alert as sent. False if another run already did. */
  claim: () => Promise<boolean>;
  /** Undoes claim() after a failed send, so the next run tries again */
  release: () => Promise<unknown>;
}

export function isAlertEmailReady(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export async function sendAlertEmail(to: string, subject: string, text: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) throw new Error("RESEND_API_KEY is not set");
  const baseUrl = process.env.RESEND_BASE_URL?.trim() || "https://api.resend.com";
  const res = await fetch(`${baseUrl}/emails`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "SiteOps/1.0",
    },
    body: JSON.stringify({
      from: process.env.ALERT_EMAIL_FROM?.trim() || "SiteOps <onboarding@resend.dev>",
      to,
      subject: subject.replace(/\s+/g, " ").slice(0, 200),
      text,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(`Email not sent: ${json?.message || `HTTP ${res.status}`}`);
  }
}

/** An alert that is sent once per value, e.g. once for each certificate expiry date. */
function onceAlert(
  kind: AlertKind,
  targetId: number,
  value: string,
  headline: string,
  detail: string
): Alert {
  return {
    headline,
    detail,
    claim: async () => {
      const res = await dbRun(
        `INSERT INTO sent_alerts (kind, target_id, value) VALUES (?, ?, ?)
         ON CONFLICT(kind, target_id) DO UPDATE SET value = excluded.value
         WHERE excluded.value > sent_alerts.value`,
        [kind, targetId, value]
      );
      return res.changes > 0;
    },
    release: () =>
      dbRun("DELETE FROM sent_alerts WHERE kind = ? AND target_id = ? AND value = ?", [
        kind,
        targetId,
        value,
      ]),
  };
}

function inDays(days: number): string {
  if (days < 0) return `${-days} day${days === -1 ? "" : "s"} ago`;
  if (days === 0) return "today";
  return `in ${days} day${days === 1 ? "" : "s"}`;
}

async function findPendingAlerts(): Promise<Alert[]> {
  const settings = await getSettings();
  const [downRows, recoveredRows, sslRows, renewals, renewalAlertRows] = await Promise.all([
    dbAll(
      `SELECT p.id, p.name, p.last_error, p.last_checked_at,
              COALESCE(p.health_url, p.primary_url) as url
       FROM projects p
       LEFT JOIN sent_alerts a ON a.kind = 'down' AND a.target_id = p.id
       WHERE p.last_status = 'down' AND p.status_manual = 'active' AND p.check_enabled = 1
         AND a.target_id IS NULL
       ORDER BY p.name`
    ),
    dbAll(
      `SELECT p.id, p.name, a.value as down_since, COALESCE(p.health_url, p.primary_url) as url
       FROM projects p
       JOIN sent_alerts a ON a.kind = 'down' AND a.target_id = p.id
       WHERE p.last_status IN ('up', 'degraded')
       ORDER BY p.name`
    ),
    dbAll(
      `SELECT p.id, p.name, p.ssl_valid_to, p.ssl_days_left
       FROM projects p
       LEFT JOIN sent_alerts a ON a.kind = 'ssl' AND a.target_id = p.id
       WHERE p.ssl_valid_to IS NOT NULL AND p.ssl_days_left <= ?
         AND p.status_manual = 'active' AND p.check_enabled = 1
         AND (a.target_id IS NULL OR p.ssl_valid_to > a.value)
       ORDER BY p.ssl_valid_to`,
      [settings.ssl_warn_days]
    ),
    listRenewals(),
    dbAll("SELECT target_id, value FROM sent_alerts WHERE kind = 'renewal'"),
  ]);

  const alerts: Alert[] = [];

  for (const row of downRows) {
    const since = String(row.last_checked_at);
    alerts.push(
      onceAlert(
        "down",
        Number(row.id),
        since,
        `Down: ${row.name}`,
        `${row.url}\n${row.last_error || "No response"} (checked ${formatUtc(since)})`
      )
    );
  }

  for (const row of recoveredRows) {
    const id = Number(row.id);
    const since = String(row.down_since);
    alerts.push({
      headline: `Back up: ${row.name}`,
      detail: `${row.url}\nWas down since ${formatUtc(since)}`,
      claim: async () => {
        const res = await dbRun(
          "DELETE FROM sent_alerts WHERE kind = 'down' AND target_id = ?",
          [id]
        );
        return res.changes > 0;
      },
      release: () =>
        dbRun("INSERT OR IGNORE INTO sent_alerts (kind, target_id, value) VALUES ('down', ?, ?)", [
          id,
          since,
        ]),
    });
  }

  for (const row of sslRows) {
    const days = Number(row.ssl_days_left);
    const validTo = String(row.ssl_valid_to);
    alerts.push(
      onceAlert(
        "ssl",
        Number(row.id),
        validTo,
        `SSL certificate ${days < 0 ? "expired" : "expires"} ${inDays(days)}: ${row.name}`,
        `Valid until ${formatUtc(validTo)}`
      )
    );
  }

  const alertedRenewals = new Map(
    renewalAlertRows.map((row) => [Number(row.target_id), String(row.value)])
  );
  for (const r of renewals) {
    const days = daysUntilDate(r.next_renewal_date);
    if (r.status !== "active" || days === null || days > settings.renewal_warn_days) continue;
    if (r.next_renewal_date <= (alertedRenewals.get(r.id) ?? "")) continue;
    alerts.push(
      onceAlert(
        "renewal",
        r.id,
        r.next_renewal_date,
        `Renewal ${days < 0 ? "was due" : "due"} ${inDays(days)}: ${r.title}`,
        `${r.currency} ${r.cost_amount}, ${formatShortDate(r.next_renewal_date)}, ` +
          (r.auto_renew ? "renews automatically" : "needs manual renewal")
      )
    );
  }

  return alerts;
}

async function saveLastAlert(result: LastAlert): Promise<void> {
  await dbRun(
    "INSERT INTO settings (key, value) VALUES ('last_alert', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [JSON.stringify(result)]
  ).catch(() => {});
}

export async function getLastAlert(): Promise<LastAlert | null> {
  const row = await dbGet("SELECT value FROM settings WHERE key = 'last_alert'");
  return row ? (JSON.parse(String(row.value)) as LastAlert) : null;
}

function formatUtc(iso: string): string {
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

/**
 * Emails everything not yet reported, as one message: sites that went down or came back,
 * and certificates and renewals that are about to expire. Never throws, so a mail problem
 * can't make health checks fail.
 */
export async function sendPendingAlerts(): Promise<AlertOutcome> {
  const claimed: Alert[] = [];
  let to = "";
  let subject = "";
  try {
    to = (await getSettings()).alert_email;
    if (!to) return { sent: 0 };

    for (const alert of await findPendingAlerts()) {
      if (await alert.claim()) claimed.push(alert);
    }
    if (claimed.length === 0) return { sent: 0 };

    const others = claimed.length - 1;
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    subject = claimed[0].headline + (others > 0 ? ` (+${others} more)` : "");
    await sendAlertEmail(
      to,
      subject,
      claimed.map((a) => `${a.headline}\n${a.detail}`).join("\n\n") +
        (host ? `\n\nOpen SiteOps: https://${host}` : "")
    );
    await saveLastAlert({ at: new Date().toISOString(), subject, to });
    return { sent: claimed.length, to };
  } catch (err) {
    for (const alert of claimed) await alert.release().catch(() => {});
    const error = err instanceof Error ? err.message : "Email not sent";
    console.error("SiteOps alerts:", error);
    if (subject) await saveLastAlert({ at: new Date().toISOString(), subject, to, error });
    return { sent: 0, to, error };
  }
}
