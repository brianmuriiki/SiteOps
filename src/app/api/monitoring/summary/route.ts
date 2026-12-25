import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  getDb,
  getSettings,
  listProjectsWithMeta,
  listRenewals,
  mapCheckRow,
} from "@/lib/db";
import { daysUntilDate, monthlyCostForRenewal } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const settings = getSettings();
  const projects = listProjectsWithMeta();
  const renewals = listRenewals();
  const db = getDb();

  const totalProjects = projects.length;
  const activeProjects = projects.filter((p) => p.status_manual !== "archived");
  const upCount = activeProjects.filter((p) => p.last_status === "up").length;
  const degradedCount = activeProjects.filter(
    (p) => p.last_status === "degraded"
  ).length;
  const downCount = activeProjects.filter((p) => p.last_status === "down").length;
  const unknownCount = activeProjects.filter(
    (p) => p.last_status === "unknown"
  ).length;

  const latencies = activeProjects
    .map((p) => p.last_latency_ms)
    .filter((v): v is number => v !== null && v !== undefined);
  const avgLatencyMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : null;

  const sslExpiringSoon = activeProjects.filter(
    (p) => p.ssl_days_left !== null && p.ssl_days_left <= settings.ssl_warn_days
  );

  const activeRenewals = renewals.filter((r) => r.status === "active");
  const monthlyCost = Number(
    activeRenewals
      .reduce(
        (sum, r) =>
          sum + monthlyCostForRenewal(r.cost_amount, r.billing_cycle, r.status),
        0
      )
      .toFixed(2)
  );
  const annualCost = Number((monthlyCost * 12).toFixed(2));

  const renewalsDueSoon = activeRenewals.filter((r) => {
    const days = daysUntilDate(r.next_renewal_date);
    return days !== null && days <= settings.renewal_warn_days;
  });

  // Category spend breakdown (monthly normalized)
  const categoryMap = new Map<string, number>();
  const providerMap = new Map<string, number>();
  for (const r of activeRenewals) {
    const monthly = monthlyCostForRenewal(r.cost_amount, r.billing_cycle, r.status);
    if (monthly <= 0) continue;
    categoryMap.set(r.category, (categoryMap.get(r.category) ?? 0) + monthly);
    const prov = r.provider || "Unspecified";
    providerMap.set(prov, (providerMap.get(prov) ?? 0) + monthly);
  }

  const costByCategory = Array.from(categoryMap.entries())
    .map(([category, monthly]) => ({
      category,
      monthly: Number(monthly.toFixed(2)),
    }))
    .sort((a, b) => b.monthly - a.monthly);

  const costByProvider = Array.from(providerMap.entries())
    .map(([provider, monthly]) => ({
      provider,
      monthly: Number(monthly.toFixed(2)),
    }))
    .sort((a, b) => b.monthly - a.monthly);

  // Recent incidents (degraded or down checks)
  const incidentRows = db
    .prepare(
      `SELECT h.*, p.name as project_name, p.primary_url
       FROM health_checks h
       JOIN projects p ON p.id = h.project_id
       WHERE h.status IN ('down', 'degraded')
       ORDER BY h.checked_at DESC
       LIMIT 30`
    )
    .all() as Array<Record<string, unknown>>;

  return NextResponse.json({
    kpis: {
      totalProjects,
      activeCount: activeProjects.length,
      upCount,
      degradedCount,
      downCount,
      unknownCount,
      avgLatencyMs,
      sslExpiringCount: sslExpiringSoon.length,
      monthlyCost,
      annualCost,
      renewalsDueSoonCount: renewalsDueSoon.length,
      currency: settings.currency,
    },
    settings,
    projects,
    renewals,
    costByCategory,
    costByProvider,
    incidents: incidentRows.map(mapCheckRow),
  });
}
