import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  dbAll,
  dbRun,
  ensureUniqueSlug,
  getProjectById,
  mapCheckRow,
  mapRenewalRow,
} from "@/lib/db";
import { slugify } from "@/lib/format";
import { projectUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  const project = await getProjectById(id);
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const url = new URL(request.url);
  const range = url.searchParams.get("range") || "7d";
  const hours = range === "24h" ? 24 : range === "30d" ? 24 * 30 : 24 * 7;
  const sinceIso = new Date(Date.now() - hours * 3_600_000).toISOString();

  // Average the whole period down to about 200 points, however often checks ran
  const bucketSeconds = (hours * 3600) / 200;

  const [checkRows, historyRows, renewalRows] = await Promise.all([
    dbAll(
      `SELECT * FROM health_checks
       WHERE project_id = ? AND checked_at >= ?
       ORDER BY checked_at DESC
       LIMIT 25`,
      [id, sinceIso]
    ),
    dbAll(
      `SELECT MAX(checked_at) as checked_at, ROUND(AVG(latency_ms)) as latency_ms
       FROM health_checks
       WHERE project_id = ? AND checked_at >= ? AND latency_ms IS NOT NULL
       GROUP BY CAST(strftime('%s', checked_at) AS INTEGER) / CAST(? AS INTEGER)
       ORDER BY checked_at ASC`,
      [id, sinceIso, bucketSeconds]
    ),
    dbAll(
      `SELECT r.*, p.name as project_name
       FROM renewals r
       LEFT JOIN projects p ON p.id = r.project_id
       WHERE r.project_id = ?
       ORDER BY r.next_renewal_date ASC`,
      [id]
    ),
  ]);

  return NextResponse.json({
    project,
    checks: checkRows.map(mapCheckRow),
    latencyHistory: historyRows.map((row) => ({
      checked_at: String(row.checked_at),
      latency_ms: Number(row.latency_ms),
    })),
    renewals: renewalRows.map(mapRenewalRow),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  const existing = await getProjectById(id);
  if (!existing) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = projectUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const updates: string[] = [];
  const params: Array<string | number | null> = [];

  const push = (col: string, val: string | number | null) => {
    updates.push(`${col} = ?`);
    params.push(val);
  };

  if (d.name !== undefined) {
    push("name", d.name);
    push("slug", await ensureUniqueSlug(slugify(d.name), id));
  }
  if (d.type !== undefined) push("type", d.type);
  if (d.environment !== undefined) push("environment", d.environment);
  if (d.status_manual !== undefined) push("status_manual", d.status_manual);
  if (d.primary_url !== undefined) push("primary_url", d.primary_url);
  if (d.health_url !== undefined) push("health_url", d.health_url);
  if (d.repo_url !== undefined) push("repo_url", d.repo_url);
  if (d.docs_url !== undefined) push("docs_url", d.docs_url);
  if (d.admin_url !== undefined) push("admin_url", d.admin_url);
  if (d.tags !== undefined) push("tags", JSON.stringify(d.tags));
  if (d.provider !== undefined) push("provider", d.provider);
  if (d.tech_stack !== undefined) push("tech_stack", d.tech_stack);
  if (d.description !== undefined) push("description", d.description);
  if (d.notes !== undefined) push("notes", d.notes);
  if (d.is_pinned !== undefined) push("is_pinned", d.is_pinned ? 1 : 0);
  if (d.check_enabled !== undefined) push("check_enabled", d.check_enabled ? 1 : 0);
  if (d.expected_status !== undefined) push("expected_status", d.expected_status);

  push("updated_at", new Date().toISOString());

  if (updates.length > 0) {
    params.push(id);
    await dbRun(
      `UPDATE projects SET ${updates.join(", ")} WHERE id = ?`,
      params
    );
  }

  if (d.links !== undefined) {
    await dbRun("DELETE FROM project_links WHERE project_id = ?", [id]);
    for (let idx = 0; idx < d.links.length; idx++) {
      const link = d.links[idx];
      await dbRun(
        "INSERT INTO project_links (project_id, label, url, category, sort_order) VALUES (?, ?, ?, ?, ?)",
        [id, link.label, link.url, link.category, link.sort_order ?? idx]
      );
    }
  }

  return NextResponse.json({ project: await getProjectById(id) });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  const res = await dbRun("DELETE FROM projects WHERE id = ?", [id]);
  if (res.changes === 0) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
