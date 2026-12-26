import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { dbAll, dbGet, dbRun, ensureUniqueSlug, updateSettings } from "@/lib/db";
import { slugify } from "@/lib/format";
import {
  projectCreateSchema,
  renewalCreateSchema,
  settingsUpdateSchema,
} from "@/lib/validation";

export const runtime = "nodejs";

const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_IMPORT_PROJECTS = 500;
const MAX_IMPORT_RENEWALS = 1000;

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_IMPORT_BYTES) {
    return NextResponse.json(
      { error: "Backup file exceeds 2 MB limit" },
      { status: 413 }
    );
  }

  let body: Record<string, unknown>;
  try {
    const rawText = await request.text();
    if (rawText.length > MAX_IMPORT_BYTES) {
      return NextResponse.json(
        { error: "Backup file exceeds 2 MB limit" },
        { status: 413 }
      );
    }
    body = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON backup file" },
      { status: 400 }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Not a SiteOps backup file" }, { status: 400 });
  }

  if (Array.isArray(body.projects) && body.projects.length > MAX_IMPORT_PROJECTS) {
    return NextResponse.json(
      { error: `Too many projects in backup (max ${MAX_IMPORT_PROJECTS})` },
      { status: 400 }
    );
  }
  if (Array.isArray(body.renewals) && body.renewals.length > MAX_IMPORT_RENEWALS) {
    return NextResponse.json(
      { error: `Too many renewals in backup (max ${MAX_IMPORT_RENEWALS})` },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  const idMap = new Map<number, number>();
  // Each existing record can match only one imported row, so similar rows stay separate
  const matchedProjectIds = new Set<number>();
  const matchedRenewalIds = new Set<number>();
  let projectsImported = 0;
  let renewalsImported = 0;
  let projectsSkipped = 0;
  let renewalsSkipped = 0;
  let invalidProjects = 0;
  let invalidRenewals = 0;

  if (body.settings && typeof body.settings === "object") {
    const parsedSettings = settingsUpdateSchema.safeParse(body.settings);
    if (parsedSettings.success) {
      await updateSettings(parsedSettings.data);
    }
  }

  if (Array.isArray(body.projects)) {
    for (const raw of body.projects) {
      const oldId =
        raw && typeof raw === "object" && "id" in raw ? Number(raw.id) : NaN;
      const parsed = projectCreateSchema.safeParse(raw);
      if (!parsed.success) {
        invalidProjects += 1;
        continue;
      }
      const p = parsed.data;
      // Names can repeat, but the exported slug is unique per project
      const rawSlug = (raw as { slug?: unknown }).slug;
      const slug = slugify(typeof rawSlug === "string" && rawSlug ? rawSlug : p.name);
      const existing = await dbGet("SELECT id FROM projects WHERE slug = ?", [slug]);
      let newId: number;
      if (existing && !matchedProjectIds.has(Number(existing.id))) {
        newId = Number(existing.id);
        projectsSkipped += 1;
        await dbRun(
          `UPDATE projects SET
            name = ?, type = ?, environment = ?, status_manual = ?,
            primary_url = ?, health_url = ?, repo_url = ?, docs_url = ?, admin_url = ?,
            tags = ?, provider = ?, tech_stack = ?, description = ?, notes = ?,
            is_pinned = ?, check_enabled = ?, expected_status = ?, updated_at = ?
           WHERE id = ?`,
          [
            p.name,
            p.type,
            p.environment,
            p.status_manual,
            p.primary_url ?? null,
            p.health_url ?? null,
            p.repo_url ?? null,
            p.docs_url ?? null,
            p.admin_url ?? null,
            JSON.stringify(p.tags ?? []),
            p.provider ?? null,
            p.tech_stack ?? null,
            p.description ?? null,
            p.notes ?? null,
            p.is_pinned ? 1 : 0,
            p.check_enabled ? 1 : 0,
            p.expected_status ?? null,
            now,
            newId,
          ]
        );
        await dbRun("DELETE FROM project_links WHERE project_id = ?", [newId]);
      } else {
        const uniqueSlug = await ensureUniqueSlug(slug);
        const res = await dbRun(
          `INSERT INTO projects (
            name, slug, type, environment, status_manual,
            primary_url, health_url, repo_url, docs_url, admin_url,
            tags, provider, tech_stack, description, notes,
            is_pinned, check_enabled, expected_status,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            p.name,
            uniqueSlug,
            p.type,
            p.environment,
            p.status_manual,
            p.primary_url ?? null,
            p.health_url ?? null,
            p.repo_url ?? null,
            p.docs_url ?? null,
            p.admin_url ?? null,
            JSON.stringify(p.tags ?? []),
            p.provider ?? null,
            p.tech_stack ?? null,
            p.description ?? null,
            p.notes ?? null,
            p.is_pinned ? 1 : 0,
            p.check_enabled ? 1 : 0,
            p.expected_status ?? null,
            now,
            now,
          ]
        );
        newId = res.lastInsertRowid;
      }
      matchedProjectIds.add(newId);
      if (Number.isInteger(oldId) && oldId > 0) {
        idMap.set(oldId, newId);
      }
      if (p.links) {
        for (let idx = 0; idx < p.links.length; idx++) {
          const lnk = p.links[idx];
          await dbRun(
            "INSERT INTO project_links (project_id, label, url, category, sort_order) VALUES (?, ?, ?, ?, ?)",
            [newId, lnk.label, lnk.url, lnk.category, lnk.sort_order ?? idx]
          );
        }
      }
      projectsImported += 1;
    }
  }

  if (Array.isArray(body.renewals)) {
    for (const raw of body.renewals) {
      const parsed = renewalCreateSchema.safeParse(raw);
      if (!parsed.success) {
        invalidRenewals += 1;
        continue;
      }
      const r = parsed.data;
      const mappedProjectId =
        r.project_id && idMap.has(r.project_id)
          ? idMap.get(r.project_id) ?? null
          : null;
      const candidates = await dbAll(
        `SELECT id FROM renewals
         WHERE title = ? AND category = ? AND billing_cycle = ?
           AND next_renewal_date = ? AND cost_amount = ?
           AND project_id IS ?`,
        [
          r.title,
          r.category,
          r.billing_cycle,
          r.next_renewal_date,
          r.cost_amount,
          mappedProjectId,
        ]
      );
      const existing = candidates.find((c) => !matchedRenewalIds.has(Number(c.id)));
      if (existing) {
        matchedRenewalIds.add(Number(existing.id));
        renewalsSkipped += 1;
        await dbRun(
          `UPDATE renewals SET
            provider = ?, account_label = ?, currency = ?, auto_renew = ?, status = ?,
            portal_url = ?, notes = ?, updated_at = ?
           WHERE id = ?`,
          [
            r.provider ?? null,
            r.account_label ?? null,
            r.currency,
            r.auto_renew ? 1 : 0,
            r.status,
            r.portal_url ?? null,
            r.notes ?? null,
            now,
            Number(existing.id),
          ]
        );
      } else {
        const inserted = await dbRun(
        `INSERT INTO renewals (
          project_id, title, category, provider, account_label,
          cost_amount, currency, billing_cycle, next_renewal_date,
          auto_renew, status, portal_url, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mappedProjectId,
          r.title,
          r.category,
          r.provider ?? null,
          r.account_label ?? null,
          r.cost_amount,
          r.currency,
          r.billing_cycle,
          r.next_renewal_date,
          r.auto_renew ? 1 : 0,
          r.status,
          r.portal_url ?? null,
          r.notes ?? null,
          now,
          now,
        ]
        );
        matchedRenewalIds.add(inserted.lastInsertRowid);
      }
      renewalsImported += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    projectsImported,
    renewalsImported,
    projectsSkipped,
    renewalsSkipped,
    invalidProjects,
    invalidRenewals,
  });
}
