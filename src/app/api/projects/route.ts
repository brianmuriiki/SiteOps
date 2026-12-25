import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  ensureUniqueSlug,
  getDb,
  getProjectById,
  listProjectsWithMeta,
} from "@/lib/db";
import { slugify } from "@/lib/format";
import { syncScheduler } from "@/lib/scheduler";
import { projectCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;
  syncScheduler();

  const projects = listProjectsWithMeta();
  return NextResponse.json({ projects });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = projectCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const db = getDb();
  const slug = ensureUniqueSlug(slugify(data.name));
  const now = new Date().toISOString();

  const result = db
    .prepare(
      `INSERT INTO projects (
        name, slug, type, environment, status_manual,
        primary_url, health_url, repo_url, docs_url, admin_url,
        tags, provider, tech_stack, description, notes,
        is_pinned, check_enabled, expected_status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      data.name,
      slug,
      data.type,
      data.environment,
      data.status_manual,
      data.primary_url ?? null,
      data.health_url ?? null,
      data.repo_url ?? null,
      data.docs_url ?? null,
      data.admin_url ?? null,
      JSON.stringify(data.tags ?? []),
      data.provider ?? null,
      data.tech_stack ?? null,
      data.description ?? null,
      data.notes ?? null,
      data.is_pinned ? 1 : 0,
      data.check_enabled ? 1 : 0,
      data.expected_status ?? null,
      now,
      now
    );

  const projectId = Number(result.lastInsertRowid);

  if (data.links && data.links.length > 0) {
    const insertLink = db.prepare(
      "INSERT INTO project_links (project_id, label, url, category, sort_order) VALUES (?, ?, ?, ?, ?)"
    );
    data.links.forEach((link, idx) => {
      insertLink.run(projectId, link.label, link.url, link.category, link.sort_order ?? idx);
    });
  }

  const created = getProjectById(projectId);
  return NextResponse.json({ project: created }, { status: 201 });
}
