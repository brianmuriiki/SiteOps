# SiteOps — Websites & Apps Control Center

A compact, high-density monitoring dashboard built with **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, and **SQLite** (using Node.js built-in `node:sqlite`).

## Features

- **Project Directory & Quick Links**: Track websites, web apps, APIs, mobile apps, and internal tools with primary URLs, health check endpoints, repositories, admin panels, docs, custom links, tags, providers, tech stacks, and operational notes.
- **Live Uptime & SSL Health Checks**: One-click single or fleet-wide HTTP/HTTPS pings with latency measurement, expected status validation, 24-check inline uptime strips, latency trend charts, incident logs, and TLS/SSL certificate issuer, trust, & expiry inspection.
- **Hosting, Billing & Renewal Tracker**: Track domains, servers, databases, email, SSL certs, storage, and SaaS subscriptions with normalized monthly/annual cost rollups, category/provider breakdown charts, urgency alerts, auto-renew status, and formula-safe CSV export.
- **AI Assistant (BYO API Keys)**: Built-in `/assistant` chat page and global topbar `AI` quick drawer supporting **OpenAI**, **Anthropic (Claude)**, **Google Gemini**, and **custom OpenAI-compatible** endpoints (OpenRouter, Groq, DeepSeek, Ollama, etc.). Injects optional live fleet context (uptime, SSL expiry, renewals, incidents) and persists conversations in SQLite. API keys are encrypted at rest using **AES-256-GCM** and masked in API responses.
- **Security Hardening**:
  - Single-admin authentication with async salted `scrypt` password hashes, atomic first-run `/setup`, and SHA-256 hashed opaque session cookies (`HttpOnly`, `SameSite=Lax`).
  - Sliding-window rate limiting on login, setup, and password endpoints (`429` + `Retry-After`).
  - Same-origin (`Origin` / `Host`) CSRF checks on all mutating API routes.
  - Strict URL protocol checks, cloud metadata IP blocking on health checks & redirects, and credential-redirect prevention in `/api/ai/test`.
  - Security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`, and conditional HSTS).
  - Restrictive SQLite permissions (`0700` directory, `0600` database files) and capped JSON import sizes.
- **Backup & Restore**: Full JSON backup export/import, renewals CSV export, optional sample dataset loader, dark/light theme toggle, and `⌘K` Quick Jump command palette.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first launch, you'll be redirected to `/setup` to create your admin account (with an option to pre-load sample data).

To configure the AI Assistant, go to **Settings → AI Assistant & API Keys**, choose a provider, paste your API key, click **Test Connection**, and save.

## Production Build

```bash
npm run build
npm run start
```

## Deploying to Vercel

A [vercel.json](./vercel.json) is included and `package.json` requires Node `>=22.5.0` for built-in `node:sqlite`.

Recommended Vercel environment variables:
- `SITEOPS_COOKIE_SECURE=true` — enforces `Secure` session cookies and HSTS
- `SITEOPS_ENCRYPTION_KEY` — persistent key for encrypting saved AI API keys across cold starts
- `ADMIN_USERNAME` / `ADMIN_PASSWORD` — optional auto-seed credentials on cold start

> **Important (Serverless Storage Caveat):** On Vercel (`VERCEL=1`), the project directory is read-only, so SiteOps automatically falls back to `/tmp/siteops/siteops.db`. Data stored in `/tmp` is **ephemeral** and resets on cold starts or redeploys. For permanent persistence, deploy to a host with a persistent disk (VPS, Docker, Railway, Fly.io) or migrate the storage layer to Turso/libSQL or Postgres.

## Optional Environment Variables

See `.env.example`:
- `SITEOPS_DB_PATH` — custom SQLite database file path (defaults to `./data/siteops.db`)
- `SITEOPS_COOKIE_SECURE` — set `true` behind HTTPS reverse proxies to enforce `Secure` session cookies and HSTS
- `SITEOPS_ENCRYPTION_KEY` — secret used to encrypt stored AI API keys at rest (if omitted, a random secret is auto-generated at `./data/.siteops-secret` with `0600` permissions)
- `ADMIN_USERNAME` / `ADMIN_PASSWORD` — optional auto-seed credentials on first run
