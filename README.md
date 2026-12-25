# SiteOps — Websites & Apps Control Center

A compact, high-density monitoring dashboard built with **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, and **SQLite** (using Node.js built-in `node:sqlite`).

## Features

- **Project Directory & Quick Links**: Track websites, web apps, APIs, mobile apps, and internal tools with primary URLs, health check endpoints, repositories, admin panels, docs, custom links, tags, providers, tech stacks, and operational notes.
- **Live Uptime & SSL Health Checks**: One-click single or fleet-wide HTTP/HTTPS pings with latency measurement, expected status validation, 24-check inline uptime strips, latency trend charts, incident logs, and TLS/SSL certificate issuer & expiry inspection.
- **Hosting, Billing & Renewal Tracker**: Track domains, servers, databases, email, SSL certs, storage, and SaaS subscriptions with normalized monthly/annual cost rollups, category/provider breakdown charts, urgency alerts, auto-renew status, and CSV export.
- **Single-Admin Auth**: Password-protected access using `scrypt` salted hashes and SHA-256 hashed opaque session cookies backed by SQLite. First run guides you through `/setup`.
- **Backup & Restore**: Full JSON backup export/import, renewals CSV export, optional sample dataset loader, dark/light theme toggle, and `⌘K` Quick Jump command palette.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first launch, you'll be redirected to `/setup` to create your admin account (with an option to pre-load sample data).

## Production Build

```bash
npm run build
npm run start
```

## Optional Environment Variables

See `.env.example`:
- `SITEOPS_DB_PATH` — custom SQLite database file path (defaults to `./data/siteops.db`)
- `SITEOPS_COOKIE_SECURE` — force `Secure` cookies (`true` behind HTTPS reverse proxies)
- `ADMIN_USERNAME` / `ADMIN_PASSWORD` — optional auto-seed credentials on first run
