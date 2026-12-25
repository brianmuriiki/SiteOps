import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getDb, mapRenewalRow } from "@/lib/db";
import { renewalUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";

function parseId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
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
    return NextResponse.json({ error: "Invalid renewal ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = renewalUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const db = getDb();
  const exists = db.prepare("SELECT id FROM renewals WHERE id = ?").get(id);
  if (!exists) {
    return NextResponse.json({ error: "Renewal not found" }, { status: 404 });
  }

  const d = parsed.data;
  const updates: string[] = [];
  const params: Array<string | number | null> = [];
  const push = (col: string, val: string | number | null) => {
    updates.push(`${col} = ?`);
    params.push(val);
  };

  if (d.project_id !== undefined) push("project_id", d.project_id);
  if (d.title !== undefined) push("title", d.title);
  if (d.category !== undefined) push("category", d.category);
  if (d.provider !== undefined) push("provider", d.provider);
  if (d.account_label !== undefined) push("account_label", d.account_label);
  if (d.cost_amount !== undefined) push("cost_amount", d.cost_amount);
  if (d.currency !== undefined) push("currency", d.currency);
  if (d.billing_cycle !== undefined) push("billing_cycle", d.billing_cycle);
  if (d.next_renewal_date !== undefined) push("next_renewal_date", d.next_renewal_date);
  if (d.auto_renew !== undefined) push("auto_renew", d.auto_renew ? 1 : 0);
  if (d.status !== undefined) push("status", d.status);
  if (d.portal_url !== undefined) push("portal_url", d.portal_url);
  if (d.notes !== undefined) push("notes", d.notes);
  push("updated_at", new Date().toISOString());

  params.push(id);
  db.prepare(`UPDATE renewals SET ${updates.join(", ")} WHERE id = ?`).run(
    ...params
  );

  const row = db
    .prepare(
      `SELECT r.*, p.name as project_name
       FROM renewals r
       LEFT JOIN projects p ON p.id = r.project_id
       WHERE r.id = ?`
    )
    .get(id) as Record<string, unknown>;

  return NextResponse.json({ renewal: mapRenewalRow(row) });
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
    return NextResponse.json({ error: "Invalid renewal ID" }, { status: 400 });
  }

  const db = getDb();
  const res = db.prepare("DELETE FROM renewals WHERE id = ?").run(id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "Renewal not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
