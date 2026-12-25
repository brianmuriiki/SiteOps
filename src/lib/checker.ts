import tls from "node:tls";
import { getDb, getProjectById, getSettings, mapProjectRow } from "./db";
import type { HealthStatus, Project } from "./types";

interface SslInfo {
  issuer: string | null;
  validTo: string | null;
  daysLeft: number | null;
  trusted: boolean | null;
}

const BLOCKED_METADATA_HOSTS = new Set([
  "169.254.169.254",
  "169.254.170.2",
  "metadata.google.internal",
  "metadata.goog",
  "fd00:ec2::254",
]);

function assertSafeTargetUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs can be checked");
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_METADATA_HOSTS.has(host) || host.startsWith("169.254.")) {
    throw new Error("Blocked cloud metadata or link-local address");
  }
  return parsed;
}

export interface CheckResult {
  project_id: number;
  status: Exclude<HealthStatus, "unknown">;
  http_status: number | null;
  latency_ms: number | null;
  ssl_issuer: string | null;
  ssl_valid_to: string | null;
  ssl_days_left: number | null;
  error_message: string | null;
  checked_at: string;
}

async function inspectSslCertificate(targetUrl: string, timeoutMs = 5000): Promise<SslInfo> {
  let parsed: URL;
  try {
    parsed = assertSafeTargetUrl(targetUrl);
  } catch {
    return { issuer: null, validTo: null, daysLeft: null, trusted: null };
  }
  if (parsed.protocol !== "https:") {
    return { issuer: null, validTo: null, daysLeft: null, trusted: null };
  }

  const host = parsed.hostname;
  const port = parsed.port ? Number(parsed.port) : 443;

  return new Promise<SslInfo>((resolve) => {
    let settled = false;
    const finish = (info: SslInfo) => {
      if (settled) return;
      settled = true;
      resolve(info);
    };

    const socket = tls.connect(
      {
        host,
        port,
        servername: host,
        rejectUnauthorized: false,
      },
      () => {
        try {
          const trusted = socket.authorized;
          const cert = socket.getPeerCertificate();
          socket.end();
          if (!cert || !cert.valid_to) {
            return finish({ issuer: null, validTo: null, daysLeft: null, trusted });
          }
          const validToDate = new Date(cert.valid_to);
          if (Number.isNaN(validToDate.getTime())) {
            return finish({ issuer: null, validTo: null, daysLeft: null, trusted });
          }
          const daysLeft = Math.floor(
            (validToDate.getTime() - Date.now()) / 86_400_000
          );
          const issuerObj = cert.issuer;
          const issuer =
            (issuerObj && (issuerObj.O || issuerObj.CN)) || null;
          finish({
            issuer: Array.isArray(issuer) ? issuer[0] : issuer ?? null,
            validTo: validToDate.toISOString(),
            daysLeft,
            trusted,
          });
        } catch {
          socket.destroy();
          finish({ issuer: null, validTo: null, daysLeft: null, trusted: null });
        }
      }
    );

    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      finish({ issuer: null, validTo: null, daysLeft: null, trusted: null });
    });

    socket.on("error", () => {
      socket.destroy();
      finish({ issuer: null, validTo: null, daysLeft: null, trusted: null });
    });
  });
}

function classifyHttpResult(
  httpStatus: number,
  latencyMs: number,
  expectedStatus: number | null,
  degradedLatencyMs: number,
  sslDaysLeft: number | null,
  sslTrusted: boolean | null
): { status: Exclude<HealthStatus, "unknown">; error: string | null } {
  if (expectedStatus !== null) {
    if (httpStatus !== expectedStatus) {
      return {
        status: httpStatus >= 500 ? "down" : "degraded",
        error: `Expected HTTP ${expectedStatus}, got ${httpStatus}`,
      };
    }
  } else if (httpStatus >= 500) {
    return { status: "down", error: `HTTP ${httpStatus} server error` };
  } else if (httpStatus >= 400) {
    return { status: "degraded", error: `HTTP ${httpStatus} response` };
  }

  if (sslDaysLeft !== null && sslDaysLeft < 0) {
    return { status: "down", error: `SSL certificate expired ${Math.abs(sslDaysLeft)}d ago` };
  }

  if (sslTrusted === false) {
    return { status: "degraded", error: "Untrusted or self-signed SSL certificate" };
  }

  if (latencyMs >= degradedLatencyMs) {
    return {
      status: "degraded",
      error: `High latency (${Math.round(latencyMs)}ms)`,
    };
  }

  return { status: "up", error: null };
}

export async function runProjectCheck(projectOrId: Project | number): Promise<CheckResult> {
  const project =
    typeof projectOrId === "number" ? getProjectById(projectOrId) : projectOrId;
  if (!project) {
    throw new Error("Project not found");
  }

  const targetUrl = project.health_url || project.primary_url;
  const nowIso = new Date().toISOString();

  if (!targetUrl) {
    throw new Error("Project has no primary or health check URL");
  }

  const parsed = assertSafeTargetUrl(targetUrl);

  const settings = getSettings();
  const timeoutMs = settings.default_timeout_ms;

  let httpStatus: number | null = null;
  let latencyMs: number | null = null;
  let fetchError: string | null = null;

  const attempt = async (method: "HEAD" | "GET") => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const start = performance.now();
    try {
      let currentUrl = targetUrl;
      let res: Response | null = null;
      for (let hop = 0; hop <= 5; hop++) {
        assertSafeTargetUrl(currentUrl);
        res = await fetch(currentUrl, {
          method,
          redirect: "manual",
          cache: "no-store",
          signal: controller.signal,
          headers: {
            "User-Agent": "SiteOps-Monitor/1.0",
          },
        });
        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get("location");
          try {
            await res.body?.cancel();
          } catch {
            // ignore
          }
          if (!location) break;
          currentUrl = new URL(location, currentUrl).toString();
          assertSafeTargetUrl(currentUrl);
          if (hop === 5) {
            throw new Error("Too many redirects");
          }
          continue;
        }
        break;
      }
      const elapsed = Math.round(performance.now() - start);
      try {
        await res?.body?.cancel();
      } catch {
        // ignore
      }
      return { status: res?.status ?? 0, latency: elapsed };
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let outcome = await attempt("HEAD");
    if (outcome.status === 405 || outcome.status === 403 || outcome.status === 501) {
      outcome = await attempt("GET");
    }
    httpStatus = outcome.status;
    latencyMs = outcome.latency;
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? `Timeout after ${timeoutMs}ms`
          : err.message
        : "Request failed";
    fetchError = message;
  }

  const sslInfo =
    parsed.protocol === "https:"
      ? await inspectSslCertificate(targetUrl, Math.min(timeoutMs, 5000))
      : { issuer: null, validTo: null, daysLeft: null, trusted: null };

  let status: Exclude<HealthStatus, "unknown"> = "down";
  let errorMessage: string | null = fetchError;

  if (httpStatus !== null && latencyMs !== null) {
    const classified = classifyHttpResult(
      httpStatus,
      latencyMs,
      project.expected_status,
      settings.degraded_latency_ms,
      sslInfo.daysLeft,
      sslInfo.trusted
    );
    status = classified.status;
    errorMessage = classified.error;
  }

  const db = getDb();
  db.prepare(
    `INSERT INTO health_checks
      (project_id, checked_at, status, http_status, latency_ms, ssl_days_left, ssl_valid_to, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    project.id,
    nowIso,
    status,
    httpStatus,
    latencyMs,
    sslInfo.daysLeft,
    sslInfo.validTo,
    errorMessage
  );

  // Recompute 24h uptime percentage
  const sinceIso = new Date(Date.now() - 86_400_000).toISOString();
  const stats = db
    .prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN status IN ('up', 'degraded') THEN 1 ELSE 0 END) as healthy
       FROM health_checks
       WHERE project_id = ? AND checked_at >= ?`
    )
    .get(project.id, sinceIso) as { total: number; healthy: number | null };

  const uptime24h =
    stats.total > 0
      ? Number((((stats.healthy ?? 0) / stats.total) * 100).toFixed(2))
      : status === "down"
      ? 0
      : 100;

  db.prepare(
    `UPDATE projects
     SET last_status = ?,
         last_http_status = ?,
         last_latency_ms = ?,
         last_checked_at = ?,
         last_error = ?,
         ssl_issuer = COALESCE(?, ssl_issuer),
         ssl_valid_to = COALESCE(?, ssl_valid_to),
         ssl_days_left = COALESCE(?, ssl_days_left),
         ssl_checked_at = CASE WHEN ? IS NOT NULL THEN ? ELSE ssl_checked_at END,
         uptime_24h = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(
    status,
    httpStatus,
    latencyMs,
    nowIso,
    errorMessage,
    sslInfo.issuer,
    sslInfo.validTo,
    sslInfo.daysLeft,
    sslInfo.validTo,
    nowIso,
    uptime24h,
    nowIso,
    project.id
  );

  // Prune old checks beyond 90 days to keep DB compact
  const pruneIso = new Date(Date.now() - 90 * 86_400_000).toISOString();
  db.prepare(
    "DELETE FROM health_checks WHERE project_id = ? AND checked_at < ?"
  ).run(project.id, pruneIso);

  return {
    project_id: project.id,
    status,
    http_status: httpStatus,
    latency_ms: latencyMs,
    ssl_issuer: sslInfo.issuer,
    ssl_valid_to: sslInfo.validTo,
    ssl_days_left: sslInfo.daysLeft,
    error_message: errorMessage,
    checked_at: nowIso,
  };
}

export async function runAllProjectChecks(
  projectIds?: number[]
): Promise<{ checked: number; results: CheckResult[]; errors: Array<{ project_id: number; error: string }> }> {
  const db = getDb();
  let rows: Array<Record<string, unknown>>;
  if (projectIds && projectIds.length > 0) {
    const placeholders = projectIds.map(() => "?").join(",");
    rows = db
      .prepare(
        `SELECT * FROM projects WHERE id IN (${placeholders}) AND (health_url IS NOT NULL OR primary_url IS NOT NULL)`
      )
      .all(...projectIds) as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(
        `SELECT * FROM projects
         WHERE check_enabled = 1
           AND status_manual != 'archived'
           AND (health_url IS NOT NULL OR primary_url IS NOT NULL)`
      )
      .all() as Array<Record<string, unknown>>;
  }

  const projects = rows.map(mapProjectRow);
  const results: CheckResult[] = [];
  const errors: Array<{ project_id: number; error: string }> = [];

  const concurrency = 5;
  let index = 0;

  const worker = async () => {
    while (index < projects.length) {
      const current = projects[index];
      index += 1;
      try {
        const res = await runProjectCheck(current);
        results.push(res);
      } catch (err) {
        errors.push({
          project_id: current.id,
          error: err instanceof Error ? err.message : "Check failed",
        });
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, projects.length) }, () => worker())
  );

  return { checked: results.length, results, errors };
}
