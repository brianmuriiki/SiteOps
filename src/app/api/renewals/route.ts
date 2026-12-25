import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getDb, listRenewals, mapRenewalRow } from "@/lib/db";
import { renewalCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  return NextResponse.json({ renewals: listRenewals() });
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

  const parsed = renewalCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();

  if (d.project_id) {
    const exists = db
      .prepare("SELECT id FROM projects WHERE id = ?")
      .get(d.project_id);
    if (!exists) {
      return NextResponse.json(
        { error: "Linked project not found" },
        { status: 400 }
      );
    }
  }

  const result = db
    .prepare(
      `INSERT INTO renewals (
        project_id, title, category, provider, account_label,
        cost_amount, currency, billing_cycle, next_renewal_date,
        auto_renew, status, portal_url, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      d.project_id ?? null,
      d.title,
      d.category,
      d.provider ?? null,
      d.account_label ?? null,
      d.cost_amount,
      d.currency,
      d.billing_cycle,
      d.next_renewal_date,
      d.auto_renew ? 1 : 0,
      d.status,
      d.portal_url ?? null,
      d.notes ?? null,
      now,
      now
    );

  const row = db
    .prepare(
      `SELECT r.*, p.name as project_name
       FROM renewals r
       LEFT JOIN projects p ON p.id = r.project_id
       WHERE r.id = ?`
    )
    .get(Number(result.lastInsertRowid)) as Record<string, unknown>;

  return NextResponse.json({ renewal: mapRenewalRow(row) }, { status: 201 });
}
