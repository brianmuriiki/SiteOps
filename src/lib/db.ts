import fs from "node:fs";
import crypto from "node:crypto";
import { createClient, type Client, type InValue } from "@libsql/client";
import { isRemoteDatabase, resolveDatabaseConfig, resolveDbPath } from "./paths";
import {
  DEFAULT_SETTINGS,
  monthlyCostsByCurrency,
  type AppSettings,
  type HealthCheck,
  type HealthCheckPoint,
  type Project,
  type ProjectLink,
  type Renewal,
} from "./types";

declare global {
  var __siteopsClient: Client | undefined;
  var __siteopsInitPromise: Promise<void> | undefined;
}

async function initSchema(client: Client): Promise<void> {
  if (!isRemoteDatabase()) {
    try {
      await client.execute("PRAGMA journal_mode = WAL");
    } catch {
      // ignore if unsupported
    }
    try {
      await client.execute("PRAGMA foreign_keys = ON");
    } catch {
      // ignore if unsupported
    }
    try {
      await client.execute("PRAGMA busy_timeout = 5000");
    } catch {
      // ignore if unsupported
    }
  }

  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL DEFAULT 'website',
      environment TEXT NOT NULL DEFAULT 'production',
      status_manual TEXT NOT NULL DEFAULT 'active',
      primary_url TEXT,
      health_url TEXT,
      repo_url TEXT,
      docs_url TEXT,
      admin_url TEXT,
      tags TEXT NOT NULL DEFAULT '[]',
      provider TEXT,
      tech_stack TEXT,
      description TEXT,
      notes TEXT,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      check_enabled INTEGER NOT NULL DEFAULT 1,
      expected_status INTEGER,
      last_status TEXT NOT NULL DEFAULT 'unknown',
      last_http_status INTEGER,
      last_latency_ms REAL,
      last_checked_at TEXT,
      last_error TEXT,
      ssl_issuer TEXT,
      ssl_valid_to TEXT,
      ssl_days_left INTEGER,
      ssl_checked_at TEXT,
      uptime_24h REAL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      url TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'other',
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS health_checks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      checked_at TEXT NOT NULL,
      status TEXT NOT NULL,
      http_status INTEGER,
      latency_ms REAL,
      ssl_days_left INTEGER,
      ssl_valid_to TEXT,
      error_message TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS renewals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'hosting',
      provider TEXT,
      account_label TEXT,
      cost_amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      billing_cycle TEXT NOT NULL DEFAULT 'yearly',
      next_renewal_date TEXT NOT NULL,
      auto_renew INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      portal_url TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_health_checks_project_time
      ON health_checks(project_id, checked_at DESC);
    CREATE INDEX IF NOT EXISTS idx_health_checks_incidents
      ON health_checks(checked_at DESC) WHERE status IN ('down', 'degraded');
    CREATE INDEX IF NOT EXISTS idx_renewals_date
      ON renewals(next_renewal_date ASC);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires
      ON sessions(expires_at);

    -- What has been emailed. target_id is a project or, for 'renewal', a renewal.
    -- sent_at stays empty until the email is accepted.
    CREATE TABLE IF NOT EXISTS alert_log (
      kind TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      value TEXT NOT NULL,
      claimed_at TEXT NOT NULL,
      sent_at TEXT,
      PRIMARY KEY (kind, target_id)
    );
    -- Replaced by alert_log: it could mark alerts as sent that never were
    DROP TABLE IF EXISTS sent_alerts;

    CREATE TABLE IF NOT EXISTS ai_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      provider TEXT NOT NULL DEFAULT 'openai',
      model TEXT NOT NULL DEFAULT 'gpt-6-luna',
      base_url TEXT,
      api_key_encrypted TEXT,
      system_prompt TEXT,
      temperature REAL NOT NULL DEFAULT 0.4,
      max_tokens INTEGER NOT NULL DEFAULT 8192,
      include_fleet_context INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      model TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_ai_messages_conv
      ON ai_messages(conversation_id, id ASC);
  `);

  // Seed default admin account if env vars provided and no admin exists yet
  const adminRes = await client.execute("SELECT COUNT(*) as count FROM admin_users");
  const adminCount = Number((adminRes.rows[0] as unknown as { count?: unknown })?.count ?? 0);
  if (
    adminCount === 0 &&
    process.env.ADMIN_PASSWORD &&
    process.env.ADMIN_PASSWORD.length >= 8
  ) {
    const username = (process.env.ADMIN_USERNAME || "admin").trim();
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto
      .scryptSync(process.env.ADMIN_PASSWORD, salt, 64)
      .toString("hex");
    const now = new Date().toISOString();
    await client.execute({
      sql: "INSERT INTO admin_users (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)",
      args: [username, `${salt}:${derived}`, now, now],
    });
  }

  if (!isRemoteDatabase()) {
    const dbPath = resolveDbPath();
    for (const suffix of ["", "-wal", "-shm"]) {
      const target = dbPath + suffix;
      if (fs.existsSync(target)) {
        try {
          fs.chmodSync(target, 0o600);
        } catch {
          // ignore if unsupported FS
        }
      }
    }
  }
}

export async function getDb(): Promise<Client> {
  if (!globalThis.__siteopsClient) {
    const cfg = resolveDatabaseConfig();
    globalThis.__siteopsClient = createClient(cfg);
  }
  if (!globalThis.__siteopsInitPromise) {
    globalThis.__siteopsInitPromise = initSchema(globalThis.__siteopsClient).catch(
      (err) => {
        globalThis.__siteopsInitPromise = undefined;
        throw err;
      }
    );
  }
  await globalThis.__siteopsInitPromise;
  return globalThis.__siteopsClient;
}

export async function dbAll(
  sql: string,
  args: InValue[] = []
): Promise<Array<Record<string, unknown>>> {
  const client = await getDb();
  const res = await client.execute({ sql, args });
  return res.rows as unknown as Array<Record<string, unknown>>;
}

export async function dbGet(
  sql: string,
  args: InValue[] = []
): Promise<Record<string, unknown> | undefined> {
  const rows = await dbAll(sql, args);
  return rows[0];
}

export async function dbRun(
  sql: string,
  args: InValue[] = []
): Promise<{ lastInsertRowid: number; changes: number }> {
  const client = await getDb();
  const res = await client.execute({ sql, args });
  return {
    lastInsertRowid: Number(res.lastInsertRowid ?? 0),
    changes: Number(res.rowsAffected ?? 0),
  };
}

export async function dbExec(sql: string): Promise<void> {
  const client = await getDb();
  await client.executeMultiple(sql);
}

function parseTags(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function mapProjectRow(row: Record<string, unknown>): Project {
  return {
    id: Number(row.id),
    name: String(row.name),
    slug: String(row.slug),
    type: String(row.type) as Project["type"],
    environment: String(row.environment) as Project["environment"],
    status_manual: String(row.status_manual) as Project["status_manual"],
    primary_url: row.primary_url ? String(row.primary_url) : null,
    health_url: row.health_url ? String(row.health_url) : null,
    repo_url: row.repo_url ? String(row.repo_url) : null,
    docs_url: row.docs_url ? String(row.docs_url) : null,
    admin_url: row.admin_url ? String(row.admin_url) : null,
    tags: parseTags(row.tags),
    provider: row.provider ? String(row.provider) : null,
    tech_stack: row.tech_stack ? String(row.tech_stack) : null,
    description: row.description ? String(row.description) : null,
    notes: row.notes ? String(row.notes) : null,
    is_pinned: Boolean(row.is_pinned),
    check_enabled: Boolean(row.check_enabled),
    expected_status:
      row.expected_status === null || row.expected_status === undefined
        ? null
        : Number(row.expected_status),
    last_status: String(row.last_status || "unknown") as Project["last_status"],
    last_http_status:
      row.last_http_status === null || row.last_http_status === undefined
        ? null
        : Number(row.last_http_status),
    last_latency_ms:
      row.last_latency_ms === null || row.last_latency_ms === undefined
        ? null
        : Number(row.last_latency_ms),
    last_checked_at: row.last_checked_at ? String(row.last_checked_at) : null,
    last_error: row.last_error ? String(row.last_error) : null,
    ssl_issuer: row.ssl_issuer ? String(row.ssl_issuer) : null,
    ssl_valid_to: row.ssl_valid_to ? String(row.ssl_valid_to) : null,
    ssl_days_left:
      row.ssl_days_left === null || row.ssl_days_left === undefined
        ? null
        : Number(row.ssl_days_left),
    ssl_checked_at: row.ssl_checked_at ? String(row.ssl_checked_at) : null,
    uptime_24h:
      row.uptime_24h === null || row.uptime_24h === undefined
        ? null
        : Number(row.uptime_24h),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function mapRenewalRow(row: Record<string, unknown>): Renewal {
  return {
    id: Number(row.id),
    project_id:
      row.project_id === null || row.project_id === undefined
        ? null
        : Number(row.project_id),
    project_name: row.project_name ? String(row.project_name) : null,
    title: String(row.title),
    category: String(row.category) as Renewal["category"],
    provider: row.provider ? String(row.provider) : null,
    account_label: row.account_label ? String(row.account_label) : null,
    cost_amount: Number(row.cost_amount ?? 0),
    currency: String(row.currency || "USD"),
    billing_cycle: String(row.billing_cycle) as Renewal["billing_cycle"],
    next_renewal_date: String(row.next_renewal_date),
    auto_renew: Boolean(row.auto_renew),
    status: String(row.status) as Renewal["status"],
    portal_url: row.portal_url ? String(row.portal_url) : null,
    notes: row.notes ? String(row.notes) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function mapLinkRow(row: Record<string, unknown>): ProjectLink {
  return {
    id: Number(row.id),
    project_id: Number(row.project_id),
    label: String(row.label),
    url: String(row.url),
    category: String(row.category) as ProjectLink["category"],
    sort_order: Number(row.sort_order ?? 0),
  };
}

export function mapCheckRow(row: Record<string, unknown>): HealthCheck {
  return {
    id: Number(row.id),
    project_id: Number(row.project_id),
    checked_at: String(row.checked_at),
    status: String(row.status) as HealthCheck["status"],
    http_status:
      row.http_status === null || row.http_status === undefined
        ? null
        : Number(row.http_status),
    latency_ms:
      row.latency_ms === null || row.latency_ms === undefined
        ? null
        : Number(row.latency_ms),
    ssl_days_left:
      row.ssl_days_left === null || row.ssl_days_left === undefined
        ? null
        : Number(row.ssl_days_left),
    ssl_valid_to: row.ssl_valid_to ? String(row.ssl_valid_to) : null,
    error_message: row.error_message ? String(row.error_message) : null,
    project_name: row.project_name ? String(row.project_name) : undefined,
    primary_url: row.primary_url ? String(row.primary_url) : null,
  };
}

export async function getSettings(): Promise<AppSettings> {
  const rows = await dbAll("SELECT key, value FROM settings");
  const map = new Map(rows.map((r) => [String(r.key), String(r.value)]));
  const num = (key: string, fallback: number) => {
    const val = map.get(key);
    const parsed = val ? Number(val) : NaN;
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  return {
    check_interval_minutes: num(
      "check_interval_minutes",
      DEFAULT_SETTINGS.check_interval_minutes
    ),
    default_timeout_ms: num(
      "default_timeout_ms",
      DEFAULT_SETTINGS.default_timeout_ms
    ),
    auto_check_enabled: map.get("auto_check_enabled") === "true",
    currency: map.get("currency") || DEFAULT_SETTINGS.currency,
    ssl_warn_days: num("ssl_warn_days", DEFAULT_SETTINGS.ssl_warn_days),
    renewal_warn_days: num(
      "renewal_warn_days",
      DEFAULT_SETTINGS.renewal_warn_days
    ),
    theme_default: map.get("theme_default") === "light" ? "light" : "dark",
    degraded_latency_ms: num(
      "degraded_latency_ms",
      DEFAULT_SETTINGS.degraded_latency_ms
    ),
    alert_email: map.get("alert_email") ?? DEFAULT_SETTINGS.alert_email,
  };
}

export async function updateSettings(
  patch: Partial<AppSettings>
): Promise<AppSettings> {
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) {
      await dbRun(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [k, String(v)]
      );
    }
  }
  return getSettings();
}

export async function listProjectsWithMeta(): Promise<Project[]> {
  const [projectRows, linksRows, recentCheckRows, renewalRows] =
    await Promise.all([
      dbAll(
        `SELECT * FROM projects
         ORDER BY is_pinned DESC,
           CASE last_status WHEN 'down' THEN 0 WHEN 'degraded' THEN 1 WHEN 'unknown' THEN 2 ELSE 3 END ASC,
           LOWER(name) ASC`
      ),
      dbAll("SELECT * FROM project_links ORDER BY sort_order ASC, id ASC"),
      dbAll(
        `SELECT project_id, checked_at, status, latency_ms, http_status
         FROM health_checks
         WHERE id IN (
           SELECT recent.id
           FROM projects p
           JOIN health_checks recent ON recent.id IN (
             SELECT id FROM health_checks
             WHERE project_id = p.id
             ORDER BY checked_at DESC
             LIMIT 24
           )
         )
         ORDER BY project_id ASC, checked_at ASC`
      ),
      dbAll(
        "SELECT project_id, cost_amount, currency, billing_cycle, status FROM renewals WHERE project_id IS NOT NULL"
      ),
    ]);

  const linksByProject = new Map<number, ProjectLink[]>();
  for (const row of linksRows) {
    const link = mapLinkRow(row);
    const list = linksByProject.get(link.project_id) ?? [];
    list.push(link);
    linksByProject.set(link.project_id, list);
  }

  const checksByProject = new Map<number, HealthCheckPoint[]>();
  for (const row of recentCheckRows) {
    const pid = Number(row.project_id);
    const list = checksByProject.get(pid) ?? [];
    list.push({
      checked_at: String(row.checked_at),
      status: String(row.status) as HealthCheckPoint["status"],
      latency_ms:
        row.latency_ms === null || row.latency_ms === undefined
          ? null
          : Number(row.latency_ms),
      http_status:
        row.http_status === null || row.http_status === undefined
          ? null
          : Number(row.http_status),
    });
    checksByProject.set(pid, list);
  }

  const renewalsByProject = new Map<number, Parameters<typeof monthlyCostsByCurrency>[0]>();
  for (const r of renewalRows) {
    const pid = Number(r.project_id);
    const list = renewalsByProject.get(pid) ?? [];
    list.push({
      cost_amount: Number(r.cost_amount ?? 0),
      billing_cycle: String(r.billing_cycle) as Renewal["billing_cycle"],
      status: String(r.status) as Renewal["status"],
      currency: String(r.currency || "USD"),
    });
    renewalsByProject.set(pid, list);
  }

  return projectRows.map((row) => {
    const p = mapProjectRow(row);
    p.links = linksByProject.get(p.id) ?? [];
    p.recent_checks = checksByProject.get(p.id) ?? [];
    p.monthly_costs = monthlyCostsByCurrency(renewalsByProject.get(p.id) ?? []);
    return p;
  });
}

export async function getProjectById(id: number): Promise<Project | null> {
  const row = await dbGet("SELECT * FROM projects WHERE id = ?", [id]);
  if (!row) return null;
  const project = mapProjectRow(row);
  const linkRows = await dbAll(
    "SELECT * FROM project_links WHERE project_id = ? ORDER BY sort_order ASC, id ASC",
    [id]
  );
  project.links = linkRows.map(mapLinkRow);
  return project;
}

export async function ensureUniqueSlug(
  baseSlug: string,
  excludeId?: number
): Promise<string> {
  let candidate = baseSlug;
  let counter = 1;
  while (true) {
    const row = excludeId
      ? await dbGet("SELECT id FROM projects WHERE slug = ? AND id != ?", [
          candidate,
          excludeId,
        ])
      : await dbGet("SELECT id FROM projects WHERE slug = ?", [candidate]);
    if (!row) return candidate;
    counter += 1;
    candidate = `${baseSlug}-${counter}`;
  }
}

export async function listRenewals(): Promise<Renewal[]> {
  const rows = await dbAll(
    `SELECT r.*, p.name as project_name
     FROM renewals r
     LEFT JOIN projects p ON p.id = r.project_id
     ORDER BY
       CASE r.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END ASC,
       r.next_renewal_date ASC`
  );
  return rows.map(mapRenewalRow);
}
