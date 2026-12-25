import { dbExec, dbGet, dbRun, ensureUniqueSlug } from "./db";
import { slugify } from "./format";

function daysFromNowIso(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

export async function seedDemoData(): Promise<{
  projectsAdded: number;
  renewalsAdded: number;
}> {
  const nowIso = new Date().toISOString();

  const existing = await dbGet("SELECT COUNT(*) as count FROM projects");
  if (Number(existing?.count ?? 0) > 0) {
    return { projectsAdded: 0, renewalsAdded: 0 };
  }

  const sampleProjects = [
    {
      name: "Acme Marketing Site",
      type: "website",
      environment: "production",
      primary_url: "https://example.com",
      health_url: "https://example.com",
      repo_url: "https://github.com/acme/marketing-site",
      docs_url: "https://docs.example.com",
      admin_url: "https://vercel.com/dashboard",
      tags: ["marketing", "nextjs", "client"],
      provider: "Vercel",
      tech_stack: "Next.js 16 · Tailwind · MDX",
      description: "Primary marketing website, landing pages, and blog.",
      is_pinned: 1,
      last_status: "up",
      last_http_status: 200,
      last_latency_ms: 142,
      ssl_issuer: "Let's Encrypt",
      ssl_days_left: 64,
      uptime_24h: 100,
      links: [
        { label: "Analytics", url: "https://plausible.io", category: "monitoring" },
        { label: "DNS Zone", url: "https://dash.cloudflare.com", category: "admin" },
      ],
    },
    {
      name: "Core Billing API",
      type: "api",
      environment: "production",
      primary_url: "https://api.example.org/v1",
      health_url: "https://api.example.org/health",
      repo_url: "https://github.com/acme/billing-api",
      docs_url: "https://api.example.org/docs",
      admin_url: "https://dashboard.stripe.com",
      tags: ["core", "payments", "node"],
      provider: "Fly.io",
      tech_stack: "Node.js · PostgreSQL · Stripe",
      description: "Subscription webhooks, invoicing, and usage metering API.",
      is_pinned: 1,
      last_status: "up",
      last_http_status: 200,
      last_latency_ms: 88,
      ssl_issuer: "Let's Encrypt",
      ssl_days_left: 19,
      uptime_24h: 99.8,
      links: [
        { label: "Logs", url: "https://fly.io/dashboard", category: "monitoring" },
        { label: "OpenAPI Spec", url: "https://api.example.org/openapi.json", category: "docs" },
      ],
    },
    {
      name: "Pulse Dashboard",
      type: "web-app",
      environment: "production",
      primary_url: "https://app.pulse.example.com",
      health_url: "https://app.pulse.example.com/api/health",
      repo_url: "https://github.com/acme/pulse-app",
      docs_url: "https://pulse.example.com/docs",
      admin_url: "https://supabase.com/dashboard",
      tags: ["saas", "react", "internal"],
      provider: "Cloudflare Pages",
      tech_stack: "React · Supabase · Drizzle",
      description: "Customer-facing analytics portal with real-time alerts.",
      is_pinned: 0,
      last_status: "degraded",
      last_http_status: 200,
      last_latency_ms: 1740,
      last_error: "High latency (1740ms)",
      ssl_issuer: "Google Trust Services",
      ssl_days_left: 48,
      uptime_24h: 96.4,
      links: [
        { label: "Sentry", url: "https://sentry.io", category: "monitoring" },
      ],
    },
    {
      name: "Field Notes Mobile",
      type: "mobile-app",
      environment: "production",
      primary_url: "https://notes.example.net",
      health_url: "https://notes.example.net/status",
      repo_url: "https://github.com/acme/field-notes",
      docs_url: "https://expo.dev",
      admin_url: "https://appstoreconnect.apple.com",
      tags: ["ios", "android", "expo"],
      provider: "Expo EAS",
      tech_stack: "React Native · SQLite · Sync API",
      description: "Offline-first field notes app for iOS and Android.",
      is_pinned: 0,
      last_status: "up",
      last_http_status: 200,
      last_latency_ms: 215,
      ssl_issuer: "ZeroSSL",
      ssl_days_left: 82,
      uptime_24h: 100,
      links: [
        { label: "Play Console", url: "https://play.google.com/console", category: "admin" },
      ],
    },
    {
      name: "Staging Storefront",
      type: "web-app",
      environment: "staging",
      primary_url: "https://staging.shop.example.com",
      health_url: "https://staging.shop.example.com/health",
      repo_url: "https://github.com/acme/storefront",
      docs_url: null,
      admin_url: null,
      tags: ["ecommerce", "staging"],
      provider: "Railway",
      tech_stack: "Next.js · Redis · Postgres",
      description: "Pre-release storefront environment for QA testing.",
      is_pinned: 0,
      last_status: "down",
      last_http_status: 502,
      last_latency_ms: 410,
      last_error: "HTTP 502 server error",
      ssl_issuer: "Let's Encrypt",
      ssl_days_left: 11,
      uptime_24h: 79.2,
      links: [],
    },
    {
      name: "Asset Optimizer CLI UI",
      type: "tool",
      environment: "development",
      primary_url: "http://localhost:4100",
      health_url: "http://localhost:4100/health",
      repo_url: "https://github.com/acme/asset-opt",
      docs_url: null,
      admin_url: null,
      tags: ["tooling", "local"],
      provider: "Self-hosted",
      tech_stack: "Vite · FastAPI · Sharp",
      description: "Internal image compression & sprite pipeline helper.",
      is_pinned: 0,
      last_status: "unknown",
      last_http_status: null,
      last_latency_ms: null,
      ssl_issuer: null,
      ssl_days_left: null,
      uptime_24h: null,
      links: [],
    },
  ];

  const projectIds = new Map<string, number>();

  for (const p of sampleProjects) {
    const slug = await ensureUniqueSlug(slugify(p.name));
    const sslValidTo =
      p.ssl_days_left !== null
        ? new Date(Date.now() + p.ssl_days_left * 86_400_000).toISOString()
        : null;
    const res = await dbRun(
      `INSERT INTO projects (
        name, slug, type, environment, status_manual,
        primary_url, health_url, repo_url, docs_url, admin_url,
        tags, provider, tech_stack, description, notes,
        is_pinned, check_enabled, expected_status,
        last_status, last_http_status, last_latency_ms, last_checked_at, last_error,
        ssl_issuer, ssl_valid_to, ssl_days_left, ssl_checked_at, uptime_24h,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 200, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.name,
        slug,
        p.type,
        p.environment,
        p.primary_url,
        p.health_url,
        p.repo_url,
        p.docs_url,
        p.admin_url,
        JSON.stringify(p.tags),
        p.provider,
        p.tech_stack,
        p.description,
        "Sample note — replace with your deployment checklist or runbook links.",
        p.is_pinned,
        p.last_status,
        p.last_http_status,
        p.last_latency_ms,
        p.last_status === "unknown" ? null : hoursAgoIso(0.1),
        p.last_error ?? null,
        p.ssl_issuer,
        sslValidTo,
        p.ssl_days_left,
        sslValidTo ? hoursAgoIso(0.1) : null,
        p.uptime_24h,
        nowIso,
        nowIso,
      ]
    );
    const pid = res.lastInsertRowid;
    projectIds.set(p.name, pid);

    for (let idx = 0; idx < p.links.length; idx++) {
      const lnk = p.links[idx];
      await dbRun(
        "INSERT INTO project_links (project_id, label, url, category, sort_order) VALUES (?, ?, ?, ?, ?)",
        [pid, lnk.label, lnk.url, lnk.category, idx]
      );
    }

    if (p.last_status !== "unknown") {
      for (let i = 23; i >= 0; i--) {
        const baseLatency = p.last_latency_ms ?? 150;
        const jitter = ((i * 37) % 90) - 35;
        let st: "up" | "degraded" | "down" = "up";
        let code = 200;
        let err: string | null = null;

        if (p.last_status === "down" && i < 5) {
          st = "down";
          code = 502;
          err = "HTTP 502 server error";
        } else if (p.last_status === "degraded" && i % 5 === 0) {
          st = "degraded";
          err = "High latency";
        }
        const latency = Math.max(40, Math.round(baseLatency + jitter));
        await dbRun(
          `INSERT INTO health_checks
            (project_id, checked_at, status, http_status, latency_ms, ssl_days_left, ssl_valid_to, error_message)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            pid,
            hoursAgoIso(i),
            st,
            code,
            st === "down" ? null : latency,
            p.ssl_days_left,
            sslValidTo,
            err,
          ]
        );
      }
    }
  }

  const sampleRenewals = [
    {
      project: "Acme Marketing Site",
      title: "example.com Domain Renewal",
      category: "domain",
      provider: "Cloudflare Registrar",
      account_label: "Main Org",
      cost_amount: 10.44,
      billing_cycle: "yearly",
      next_renewal_date: daysFromNowIso(14),
      auto_renew: 1,
      portal_url: "https://dash.cloudflare.com",
    },
    {
      project: "Acme Marketing Site",
      title: "Vercel Pro Hosting",
      category: "hosting",
      provider: "Vercel",
      account_label: "team-acme",
      cost_amount: 20,
      billing_cycle: "monthly",
      next_renewal_date: daysFromNowIso(9),
      auto_renew: 1,
      portal_url: "https://vercel.com/account/billing",
    },
    {
      project: "Core Billing API",
      title: "Fly.io Compute & Volumes",
      category: "hosting",
      provider: "Fly.io",
      account_label: "prod-org",
      cost_amount: 34.5,
      billing_cycle: "monthly",
      next_renewal_date: daysFromNowIso(21),
      auto_renew: 1,
      portal_url: "https://fly.io/dashboard",
    },
    {
      project: "Pulse Dashboard",
      title: "Supabase Pro Database",
      category: "database",
      provider: "Supabase",
      account_label: "pulse-prod",
      cost_amount: 25,
      billing_cycle: "monthly",
      next_renewal_date: daysFromNowIso(6),
      auto_renew: 1,
      portal_url: "https://supabase.com/dashboard/org/_/billing",
    },
    {
      project: "Field Notes Mobile",
      title: "Apple Developer Program",
      category: "saas",
      provider: "Apple",
      account_label: "Personal Dev",
      cost_amount: 99,
      billing_cycle: "yearly",
      next_renewal_date: daysFromNowIso(42),
      auto_renew: 0,
      portal_url: "https://developer.apple.com/account",
    },
    {
      project: "Staging Storefront",
      title: "Railway Hobby Workspace",
      category: "hosting",
      provider: "Railway",
      account_label: "qa-team",
      cost_amount: 15,
      billing_cycle: "monthly",
      next_renewal_date: daysFromNowIso(18),
      auto_renew: 1,
      portal_url: "https://railway.app/account/billing",
    },
    {
      project: null,
      title: "Google Workspace Business",
      category: "email",
      provider: "Google",
      account_label: "shared-ops",
      cost_amount: 72,
      billing_cycle: "yearly",
      next_renewal_date: daysFromNowIso(75),
      auto_renew: 1,
      portal_url: "https://admin.google.com",
    },
    {
      project: null,
      title: "Backblaze B2 Offsite Backups",
      category: "storage",
      provider: "Backblaze",
      account_label: "infra-backups",
      cost_amount: 18,
      billing_cycle: "quarterly",
      next_renewal_date: daysFromNowIso(27),
      auto_renew: 1,
      portal_url: "https://secure.backblaze.com",
    },
  ];

  for (const r of sampleRenewals) {
    await dbRun(
      `INSERT INTO renewals (
        project_id, title, category, provider, account_label,
        cost_amount, currency, billing_cycle, next_renewal_date,
        auto_renew, status, portal_url, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?, 'active', ?, ?, ?, ?)`,
      [
        r.project ? projectIds.get(r.project) ?? null : null,
        r.title,
        r.category,
        r.provider,
        r.account_label,
        r.cost_amount,
        r.billing_cycle,
        r.next_renewal_date,
        r.auto_renew,
        r.portal_url,
        "Sample billing entry",
        nowIso,
        nowIso,
      ]
    );
  }

  return {
    projectsAdded: sampleProjects.length,
    renewalsAdded: sampleRenewals.length,
  };
}

export async function clearAllData(): Promise<void> {
  await dbExec(`
    DELETE FROM health_checks;
    DELETE FROM project_links;
    DELETE FROM renewals;
    DELETE FROM projects;
  `);
}
