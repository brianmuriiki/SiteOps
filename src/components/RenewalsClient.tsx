"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Download,
  ExternalLink,
  Plus,
  Search,
  Settings2,
  Trash2,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { RenewalUrgencyBadge } from "./StatusBadge";
import { CostChart } from "./CostChart";
import { RenewalModal } from "./RenewalModal";
import { useToast } from "./Toast";
import { apiFetch } from "@/lib/api-client";
import {
  billingCycleLabel,
  formatCurrency,
  formatCurrencyTotals,
  formatShortDate,
  RENEWAL_CATEGORIES,
} from "@/lib/format";
import {
  daysUntilDate,
  monthlyCostForRenewal,
  monthlyCostsByCurrency,
  pickChartCurrency,
  type AppSettings,
  type Project,
  type Renewal,
} from "@/lib/types";

export function RenewalsClient({ username }: { username: string }) {
  const { toast } = useToast();
  const [renewals, setRenewals] = useState<Renewal[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Renewal | null>(null);

  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("active");

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/monitoring/summary", { cache: "no-store" });
      const json = (await res.json()) as {
        renewals: Renewal[];
        projects: Project[];
        settings: AppSettings;
      };
      setRenewals(json.renewals ?? []);
      setProjects(json.projects ?? []);
      setSettings(json.settings ?? null);
    } catch {
      toast("Failed to load renewals", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const currency = settings?.currency || "USD";
  const warnDays = settings?.renewal_warn_days ?? 30;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return renewals.filter((r) => {
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        (r.provider ?? "").toLowerCase().includes(q) ||
        (r.project_name ?? "").toLowerCase().includes(q) ||
        (r.account_label ?? "").toLowerCase().includes(q)
      );
    });
  }, [renewals, query, categoryFilter, statusFilter]);

  const stats = useMemo(() => {
    const active = renewals.filter((r) => r.status === "active");
    const monthlyCosts = monthlyCostsByCurrency(active);
    const chartCurrency = pickChartCurrency(monthlyCosts, currency);
    const dueSoon = active.filter((r) => {
      const d = daysUntilDate(r.next_renewal_date);
      return d !== null && d <= warnDays;
    }).length;
    const manualCount = active.filter((r) => !r.auto_renew).length;

    const byCategory = new Map<string, number>();
    for (const r of active) {
      if (r.currency !== chartCurrency) continue;
      const m = monthlyCostForRenewal(r.cost_amount, r.billing_cycle, r.status);
      if (m > 0) byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + m);
    }
    const chartData = Array.from(byCategory.entries())
      .map(([cat, m]) => ({ label: cat.toUpperCase(), monthly: Number(m.toFixed(2)) }))
      .sort((a, b) => b.monthly - a.monthly);

    return { monthlyCosts, chartCurrency, dueSoon, manualCount, chartData };
  }, [renewals, warnDays, currency]);

  const handleDelete = async (r: Renewal) => {
    if (!confirm(`Delete "${r.title}"?`)) return;
    const res = await apiFetch(`/api/renewals/${r.id}`, { method: "DELETE" });
    if (res.ok) {
      toast("Renewal deleted", "success");
      load();
    }
  };

  return (
    <AppShell
      title="Renewals & Costs"
      subtitle="Domains, hosting servers, databases, SaaS subscriptions & renewal dates"
      projects={projects}
      username={username}
      headerActions={
        <div className="flex items-center gap-1.5">
          <a
            href="/api/export?format=csv"
            className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px]"
          >
            <Download className="h-3 w-3" />
            <span className="hidden sm:inline">CSV</span>
          </a>
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className="btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Renewal
          </button>
        </div>
      }
    >
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-4">
        <SummaryCard
          label="Monthly Normalized"
          value={formatCurrencyTotals(stats.monthlyCosts, currency)}
          sub="Active recurring subscriptions"
        />
        <SummaryCard
          label="Annual Projection"
          value={formatCurrencyTotals(stats.monthlyCosts, currency, 12)}
          sub="12-month run rate"
        />
        <SummaryCard
          label={`Due Within ${warnDays}d`}
          value={String(stats.dueSoon)}
          sub="Renewals approaching"
          accent={stats.dueSoon > 0 ? "var(--warn-text)" : undefined}
        />
        <SummaryCard
          label="Manual Renewals"
          value={String(stats.manualCount)}
          sub="Auto-renew disabled"
          accent={stats.manualCount > 0 ? "var(--accent-text)" : undefined}
        />
      </div>

      {/* Chart + Table */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
        <section className="surface-card rounded-lg xl:col-span-3 overflow-hidden">
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="relative">
              <Search
                className="h-3 w-3 absolute left-2 top-1/2 -translate-y-1/2"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, provider, project..."
                className="input-field rounded-md pl-7 pr-2 py-1 text-[11px] w-56"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="input-field rounded-md px-2 py-1 text-[11px]"
              >
                <option value="all">All categories</option>
                {RENEWAL_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="input-field rounded-md px-2 py-1 text-[11px]"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="cancelled">Cancelled</option>
                <option value="all">All status</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr
                  className="border-b text-[10px] font-semibold uppercase tracking-wider"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-muted)",
                  }}
                >
                  <th className="py-2 pl-3 pr-2">Item</th>
                  <th className="py-2 px-2">Category</th>
                  <th className="py-2 px-2 hidden md:table-cell">Provider / Account</th>
                  <th className="py-2 px-2 text-right">Cost</th>
                  <th className="py-2 px-2">Next Renewal</th>
                  <th className="py-2 px-2 text-center hidden sm:table-cell">Auto</th>
                  <th className="py-2 pl-2 pr-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                      Loading renewals...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                      No renewal entries match your filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((r) => (
                    <tr key={r.id} className="row-hover">
                      <td className="py-2 pl-3 pr-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium">{r.title}</span>
                          {r.portal_url && (
                            <a
                              href={r.portal_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="opacity-60 hover:opacity-100"
                              title="Open billing portal"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                          {r.project_id && r.project_name ? (
                            <Link href={`/projects/${r.project_id}`} className="hover:underline">
                              {r.project_name}
                            </Link>
                          ) : (
                            "Shared account"
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-2">
                        <span
                          className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded"
                          style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-secondary)" }}
                        >
                          {r.category}
                        </span>
                      </td>
                      <td className="py-2 px-2 hidden md:table-cell text-[11px]" style={{ color: "var(--text-secondary)" }}>
                        <div>{r.provider || "—"}</div>
                        {r.account_label && (
                          <div className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                            {r.account_label}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-[11px] tabular-nums whitespace-nowrap">
                        <div>
                          {formatCurrency(r.cost_amount, r.currency)}
                          <span style={{ color: "var(--text-muted)" }}>
                            {billingCycleLabel(r.billing_cycle)}
                          </span>
                        </div>
                        <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                          ≈ {formatCurrency(
                            monthlyCostForRenewal(r.cost_amount, r.billing_cycle, r.status),
                            r.currency
                          )}/mo
                        </div>
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
                            {formatShortDate(r.next_renewal_date)}
                          </span>
                          <RenewalUrgencyBadge
                            days={daysUntilDate(r.next_renewal_date)}
                            warnDays={warnDays}
                          />
                        </div>
                      </td>
                      <td className="py-2 px-2 text-center hidden sm:table-cell">
                        <span
                          className="font-mono text-[10px] px-1.5 py-0.5 rounded"
                          style={{
                            backgroundColor: r.auto_renew ? "var(--up-soft)" : "var(--warn-soft)",
                            color: r.auto_renew ? "var(--up-text)" : "var(--warn-text)",
                          }}
                        >
                          {r.auto_renew ? "AUTO" : "MAN"}
                        </span>
                      </td>
                      <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(r);
                            setModalOpen(true);
                          }}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          className="p-1 rounded hover:opacity-80 cursor-pointer ml-1"
                          style={{ color: "var(--down-text)" }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="surface-card rounded-lg overflow-hidden h-fit">
          <div
            className="px-3.5 py-2.5 border-b"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
              Spend by Category
            </h2>
          </div>
          <div className="p-3">
            <CostChart data={stats.chartData} currency={stats.chartCurrency} height={240} />
            {stats.monthlyCosts.length > 1 && (
              <p className="text-[10px] mt-1" style={{ color: "var(--text-muted)" }}>
                Chart shows {stats.chartCurrency} costs only
              </p>
            )}
          </div>
        </section>
      </div>

      <RenewalModal
        open={modalOpen}
        renewal={editing}
        projects={projects}
        defaultCurrency={currency}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          toast(editing ? "Renewal updated" : "Renewal added", "success");
          load();
        }}
      />
    </AppShell>
  );
}

function SummaryCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: string;
}) {
  return (
    <div className="surface-card rounded-lg px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wider mb-1" style={{ color: "var(--text-muted)" }}>
        {label}
      </div>
      <div
        className="text-lg font-semibold font-mono tabular-nums"
        style={{ color: accent || "var(--text-primary)" }}
      >
        {value}
      </div>
      <div className="text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
        {sub}
      </div>
    </div>
  );
}
