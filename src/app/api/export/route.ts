import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getSettings, listProjectsWithMeta, listRenewals } from "@/lib/db";
import { csvEscape } from "@/lib/format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const url = new URL(request.url);
  const format = url.searchParams.get("format") || "json";

  if (format === "csv") {
    const renewals = await listRenewals();
    const header = [
      "Title",
      "Project",
      "Category",
      "Provider",
      "Account",
      "Cost",
      "Currency",
      "Cycle",
      "Next Renewal",
      "Auto Renew",
      "Status",
      "Portal URL",
      "Notes",
    ].join(",");
    const rows = renewals.map((r) =>
      [
        r.title,
        r.project_name || "",
        r.category,
        r.provider || "",
        r.account_label || "",
        r.cost_amount,
        r.currency,
        r.billing_cycle,
        r.next_renewal_date,
        r.auto_renew ? "Yes" : "No",
        r.status,
        r.portal_url || "",
        r.notes || "",
      ]
        .map(csvEscape)
        .join(",")
    );
    const csv = [header, ...rows].join("\n");
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="siteops-renewals.csv"',
      },
    });
  }

  const [settings, projects, renewals] = await Promise.all([
    getSettings(),
    listProjectsWithMeta(),
    listRenewals(),
  ]);
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    projects,
    renewals,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="siteops-backup.json"',
    },
  });
}
