"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  GitBranch,
  Globe,
  Pin,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { AppShell } from "./AppShell";
import {
  EnvBadge,
  RenewalUrgencyBadge,
  SslBadge,
  StatusPill,
  TypeBadge,
} from "./StatusBadge";
import { UptimeStrip } from "./UptimeStrip";
import { CostChart } from "./CostChart";
import { ProjectModal } from "./ProjectModal";
import { useToast } from "./Toast";
import { apiFetch } from "@/lib/api-client";
import {
  billingCycleLabel,
  formatCurrency,
  formatCurrencyTotals,
  formatLatency,
  formatRelativeTime,
  formatShortDate,
  formatUrlHost,
} from "@/lib/format";
import {
  type AlertOutcome,
  daysUntilDate,
  type AppSettings,
  type CurrencyTotal,
  type Project,
  type Renewal,
} from "@/lib/types";

interface SummaryPayload {
  kpis: {
    totalProjects: number;
    activeCount: number;
    upCount: number;
    degradedCount: number;
    downCount: number;
    unknownCount: number;
    avgLatencyMs: number | null;
    sslExpiringCount: number;
    monthlyCosts: CurrencyTotal[];
    renewalsDueSoonCount: number;
    currency: string;
  };
  settings: AppSettings;
  projects: Project[];
  renewals: Renewal[];
  chartCurrency: string;
  costByCategory: Array<{ category: string; monthly: number }>;
  costByProvider: Array<{ provider: string; monthly: number }>;
}

export function OverviewClient({ username }: { username: string }) {
  const { toast, toastAlerts } = useToast();
  const [data, setData] = useState<SummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingAll, setCheckingAll] = useState(false);
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [envFilter, setEnvFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [costView, setCostView] = useState<"category" | "provider">("category");

  const loadSummary = useCallback(async () => {
    try {
      const res = await apiFetch("/api/monitoring/summary", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load");
      const json = (await res.json()) as SummaryPayload;
      setData(json);
    } catch {
      toast("Could not refresh dashboard data", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleCheckAll = async () => {
    setCheckingAll(true);
    try {
      const res = await apiFetch("/api/checks/run-all", { method: "POST" });
      const json = (await res.json()) as {
        checked: number;
        errors: Array<{ project_id: number; error: string }>;
        alerts?: AlertOutcome;
      };
      toast(
        `Checked ${json.checked} site${json.checked === 1 ? "" : "s"}${
          json.errors.length ? ` (${json.errors.length} skipped/failed)` : ""
        }`,
        json.errors.length ? "info" : "success"
      );
      toastAlerts(json.alerts);
      await loadSummary();
    } catch {
      toast("Health check sweep failed", "error");
    } finally {
      setCheckingAll(false);
    }
  };

  const handleCheckOne = async (project: Project) => {
    setCheckingId(project.id);
    try {
      const res = await apiFetch(`/api/projects/${project.id}/check`, {
        method: "POST",
      });
      const json = (await res.json()) as {
        error?: string;
        result?: { status: string; latency_ms: number | null };
        alerts?: AlertOutcome;
      };
      if (!res.ok) {
        toast(json.error || `Failed to check ${project.name}`, "error");
      } else {
        toast(
          `${project.name}: ${json.result?.status.toUpperCase()} (${formatLatency(
            json.result?.latency_ms
          )})`,
          json.result?.status === "down" ? "error" : "success"
        );
        toastAlerts(json.alerts);
      }
      await loadSummary();
    } catch {
      toast(`Failed to check ${project.name}`, "error");
    } finally {
      setCheckingId(null);
    }
  };

  const filteredProjects = useMemo(() => {
    const list = data?.projects ?? [];
    const q = query.trim().toLowerCase();
    return list.filter((p) => {
      if (statusFilter !== "all" && p.last_status !== statusFilter) return false;
      if (envFilter !== "all" && p.environment !== envFilter) return false;
      if (typeFilter !== "all" && p.type !== typeFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.primary_url ?? "").toLowerCase().includes(q) ||
        (p.provider ?? "").toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [data, query, statusFilter, envFilter, typeFilter]);

  const upcomingItems = useMemo(() => {
    if (!data) return [];
    const items: Array<{
      id: string;
      kind: "renewal" | "ssl";
      title: string;
      subtitle: string;
      daysLeft: number;
      dateStr: string;
      meta: string;
      href: string;
    }> = [];

    for (const r of data.renewals) {
      if (r.status !== "active") continue;
      const days = daysUntilDate(r.next_renewal_date);
      if (days === null || days > 90) continue;
      items.push({
        id: `r-${r.id}`,
        kind: "renewal",
        title: r.title,
        subtitle: [r.provider, r.project_name].filter(Boolean).join(" · ") || r.category,
        daysLeft: days,
        dateStr: formatShortDate(r.next_renewal_date),
        meta: `${formatCurrency(r.cost_amount, r.currency)}${billingCycleLabel(
          r.billing_cycle
        )}`,
        href: "/renewals",
      });
    }

    for (const p of data.projects) {
      if (p.ssl_days_left === null || p.ssl_days_left > data.settings.ssl_warn_days)
        continue;
      items.push({
        id: `ssl-${p.id}`,
        kind: "ssl",
        title: `SSL: ${p.name}`,
        subtitle: p.ssl_issuer || formatUrlHost(p.primary_url),
        daysLeft: p.ssl_days_left,
        dateStr: formatShortDate(p.ssl_valid_to),
        meta: "TLS cert",
        href: `/projects/${p.id}`,
      });
    }

    return items.sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 8);
  }, [data]);

  const costData = useMemo(() => {
    if (!data) return [];
    return costView === "category"
      ? data.costByCategory.map((c) => ({
          label: c.category.toUpperCase(),
          monthly: c.monthly,
        }))
      : data.costByProvider.slice(0, 7).map((p) => ({
          label: p.provider,
          monthly: p.monthly,
        }));
  }, [data, costView]);

  const kpis = data?.kpis;
  const currency = kpis?.currency || "USD";

  return (
    <AppShell
      title="Overview"
      subtitle="Live fleet status, quick links, SSL expiry & recurring costs"
      projects={data?.projects}
      upCount={kpis?.upCount}
      totalCount={kpis?.activeCount}
      checkingAll={checkingAll}
      onCheckAll={handleCheckAll}
      onAddProject={() => {
        setEditingProject(null);
        setModalOpen(true);
      }}
      username={username}
    >
      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5 mb-4">
        <KpiCard
          label="Sites & Apps"
          value={kpis ? String(kpis.totalProjects) : "—"}
          sub={kpis ? `${kpis.activeCount} active` : "Loading"}
          icon={<Globe className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />}
        />
        <KpiCard
          label="Healthy / Up"
          value={kpis ? String(kpis.upCount) : "—"}
          sub={
            kpis && kpis.activeCount > 0
              ? `${Math.round((kpis.upCount / kpis.activeCount) * 100)}% online`
              : "—"
          }
          accent="var(--up-text)"
          icon={<CheckCircle2 className="h-3.5 w-3.5" style={{ color: "var(--up)" }} />}
        />
        <KpiCard
          label="Issues"
          value={kpis ? String(kpis.downCount + kpis.degradedCount) : "—"}
          sub={kpis ? `${kpis.downCount} down · ${kpis.degradedCount} slow` : "—"}
          accent={
            kpis && kpis.downCount > 0
              ? "var(--down-text)"
              : kpis && kpis.degradedCount > 0
              ? "var(--warn-text)"
              : undefined
          }
          icon={
            <AlertTriangle
              className="h-3.5 w-3.5"
              style={{
                color:
                  kpis && kpis.downCount > 0
                    ? "var(--down)"
                    : kpis && kpis.degradedCount > 0
                    ? "var(--warn)"
                    : "var(--text-muted)",
              }}
            />
          }
        />
        <KpiCard
          label="Avg Latency"
          value={formatLatency(kpis?.avgLatencyMs)}
          sub="Across latest pings"
          icon={<Activity className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />}
        />
        <KpiCard
          label={`SSL ≤ ${data?.settings.ssl_warn_days ?? 30}d`}
          value={kpis ? String(kpis.sslExpiringCount) : "—"}
          sub="Expiring soon"
          accent={kpis && kpis.sslExpiringCount > 0 ? "var(--warn-text)" : undefined}
          icon={
            <ShieldAlert
              className="h-3.5 w-3.5"
              style={{
                color:
                  kpis && kpis.sslExpiringCount > 0 ? "var(--warn)" : "var(--up)",
              }}
            />
          }
        />
        <KpiCard
          label="Monthly Cost"
          value={kpis ? formatCurrencyTotals(kpis.monthlyCosts, currency) : "—"}
          sub={kpis ? `${formatCurrencyTotals(kpis.monthlyCosts, currency, 12)} / yr est.` : "—"}
          icon={<CreditCard className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />}
        />
      </div>

      {/* Live Health Table */}
      <section className="surface-card rounded-lg overflow-hidden mb-4">
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold tracking-tight uppercase" style={{ color: "var(--text-secondary)" }}>
              Service Fleet
            </h2>
            <span
              className="font-mono text-[10px] px-1.5 py-0.5 rounded tabular-nums"
              style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-muted)" }}
            >
              {filteredProjects.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search
                className="h-3 w-3 absolute left-2 top-1/2 -translate-y-1/2"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter name, URL, tag..."
                className="input-field rounded-md pl-7 pr-2 py-1 text-[11px] w-44 sm:w-52"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field rounded-md px-2 py-1 text-[11px]"
              aria-label="Filter by status"
            >
              <option value="all">All status</option>
              <option value="up">Up</option>
              <option value="degraded">Slow</option>
              <option value="down">Down</option>
              <option value="unknown">Idle</option>
            </select>

            <select
              value={envFilter}
              onChange={(e) => setEnvFilter(e.target.value)}
              className="input-field rounded-md px-2 py-1 text-[11px]"
              aria-label="Filter by environment"
            >
              <option value="all">All env</option>
              <option value="production">Prod</option>
              <option value="staging">Staging</option>
              <option value="development">Dev</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="input-field rounded-md px-2 py-1 text-[11px]"
              aria-label="Filter by type"
            >
              <option value="all">All types</option>
              <option value="website">Website</option>
              <option value="web-app">Web App</option>
              <option value="api">API</option>
              <option value="mobile-app">Mobile App</option>
              <option value="tool">Tool</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                className="border-b text-[10px] font-semibold uppercase tracking-wider"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--text-muted)",
                }}
              >
                <th className="py-2 pl-3 pr-2 w-20">Status</th>
                <th className="py-2 px-2">Project</th>
                <th className="py-2 px-2 hidden md:table-cell">Quick Links</th>
                <th className="py-2 px-2 hidden lg:table-cell">24-Check Strip</th>
                <th className="py-2 px-2 text-right w-14">HTTP</th>
                <th className="py-2 px-2 text-right w-20">Latency</th>
                <th className="py-2 px-2 text-right w-16 hidden sm:table-cell">SSL</th>
                <th className="py-2 px-2 text-right w-20 hidden xl:table-cell">Cost/mo</th>
                <th className="py-2 px-2 text-right w-20 hidden sm:table-cell">Checked</th>
                <th className="py-2 pl-2 pr-3 text-right w-40">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y text-xs" style={{ borderColor: "var(--border-subtle)" }}>
              {loading ? (
                <tr>
                  <td
                    colSpan={10}
                    className="py-10 text-center text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Loading monitoring fleet...
                  </td>
                </tr>
              ) : filteredProjects.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center">
                    <p className="text-xs mb-2" style={{ color: "var(--text-muted)" }}>
                      {data && data.projects.length === 0
                        ? "No websites or apps added yet."
                        : "No projects match your filters."}
                    </p>
                    {data && data.projects.length === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProject(null);
                          setModalOpen(true);
                        }}
                        className="btn-primary rounded-md px-3 py-1.5 text-xs cursor-pointer"
                      >
                        Add Your First Site
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredProjects.map((p) => (
                  <tr key={p.id} className="row-hover transition-colors">
                    <td className="py-2 pl-3 pr-2 whitespace-nowrap">
                      <StatusPill status={p.last_status} compact />
                    </td>
                    <td className="py-2 px-2 max-w-[260px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {p.is_pinned && (
                          <Pin className="h-3 w-3 shrink-0" style={{ color: "var(--accent)" }} />
                        )}
                        <Link
                          href={`/projects/${p.id}`}
                          className="font-medium truncate hover:underline"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {p.name}
                        </Link>
                        <TypeBadge type={p.type} />
                        <EnvBadge env={p.environment} />
                      </div>
                      <div
                        className="flex items-center gap-2 text-[11px] font-mono truncate mt-0.5"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <span className="truncate">{formatUrlHost(p.primary_url)}</span>
                        {p.provider && (
                          <span className="hidden sm:inline opacity-75">· {p.provider}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2 hidden md:table-cell whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        {p.primary_url && (
                          <QuickIconLink href={p.primary_url} title="Open live site">
                            <ExternalLink className="h-3.5 w-3.5" />
                          </QuickIconLink>
                        )}
                        {p.repo_url && (
                          <QuickIconLink href={p.repo_url} title="Repository">
                            <GitBranch className="h-3.5 w-3.5" />
                          </QuickIconLink>
                        )}
                        {p.admin_url && (
                          <QuickIconLink href={p.admin_url} title="Admin panel">
                            <Wrench className="h-3.5 w-3.5" />
                          </QuickIconLink>
                        )}
                        {p.docs_url && (
                          <QuickIconLink href={p.docs_url} title="Documentation">
                            <BookOpen className="h-3.5 w-3.5" />
                          </QuickIconLink>
                        )}
                        {p.links && p.links.length > 0 && (
                          <Link
                            href={`/projects/${p.id}`}
                            className="font-mono text-[10px] px-1 py-0.5 rounded"
                            style={{
                              backgroundColor: "var(--bg-elevated)",
                              color: "var(--text-muted)",
                            }}
                            title={`${p.links.length} custom link(s)`}
                          >
                            +{p.links.length}
                          </Link>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2 hidden lg:table-cell whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <UptimeStrip checks={p.recent_checks} slots={20} />
                        {p.uptime_24h !== null && (
                          <span
                            className="font-mono text-[10px] tabular-nums w-10 text-right"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {p.uptime_24h.toFixed(0)}%
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className="py-2 px-2 text-right font-mono text-[11px] tabular-nums whitespace-nowrap"
                      style={{
                        color:
                          p.last_http_status === null
                            ? "var(--text-muted)"
                            : p.last_http_status >= 500
                            ? "var(--down-text)"
                            : p.last_http_status >= 400
                            ? "var(--warn-text)"
                            : "var(--up-text)",
                      }}
                    >
                      {p.last_http_status ?? "—"}
                    </td>
                    <td
                      className="py-2 px-2 text-right font-mono text-[11px] tabular-nums whitespace-nowrap"
                      style={{
                        color:
                          p.last_latency_ms === null
                            ? "var(--text-muted)"
                            : p.last_latency_ms >= (data?.settings.degraded_latency_ms ?? 1500)
                            ? "var(--warn-text)"
                            : "var(--text-secondary)",
                      }}
                    >
                      {formatLatency(p.last_latency_ms)}
                    </td>
                    <td className="py-2 px-2 text-right hidden sm:table-cell whitespace-nowrap">
                      <SslBadge
                        daysLeft={p.ssl_days_left}
                        warnDays={data?.settings.ssl_warn_days ?? 30}
                      />
                    </td>
                    <td
                      className="py-2 px-2 text-right font-mono text-[11px] tabular-nums hidden xl:table-cell whitespace-nowrap"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {p.monthly_costs?.length
                        ? formatCurrencyTotals(p.monthly_costs, currency)
                        : "—"}
                    </td>
                    <td
                      className="py-2 px-2 text-right font-mono text-[10px] tabular-nums hidden sm:table-cell whitespace-nowrap"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {formatRelativeTime(p.last_checked_at)}
                    </td>
                    <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCheckOne(p)}
                          disabled={checkingId === p.id || (!p.primary_url && !p.health_url)}
                          className="p-1 rounded hover:opacity-80 disabled:opacity-35 cursor-pointer"
                          style={{ color: "var(--text-secondary)" }}
                          title="Run live health check"
                          aria-label={`Check ${p.name}`}
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              checkingId === p.id ? "animate-spin" : ""
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProject(p);
                            setModalOpen(true);
                          }}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                          style={{ color: "var(--text-secondary)" }}
                          title="Edit project"
                          aria-label={`Edit ${p.name}`}
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                        </button>
                        <Link
                          href={`/projects/${p.id}`}
                          className="btn-ghost inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium ml-0.5"
                          style={{ color: "var(--accent-text)" }}
                          title="Open project details & analytics"
                          aria-label={`Open ${p.name} view`}
                        >
                          <span>Open View</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom 2-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Upcoming Renewals & SSL Expiries */}
        <section className="surface-card rounded-lg overflow-hidden">
          <div
            className="flex items-center justify-between px-3 py-2.5 border-b"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center gap-2">
              <CalendarClock className="h-3.5 w-3.5" style={{ color: "var(--warn)" }} />
              <h2
                className="text-xs font-semibold uppercase tracking-tight"
                style={{ color: "var(--text-secondary)" }}
              >
                Upcoming Renewals & SSL
              </h2>
            </div>
            <Link
              href="/renewals"
              className="text-[11px] font-medium hover:underline"
              style={{ color: "var(--accent-text)" }}
            >
              Manage all →
            </Link>
          </div>
          <div className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
            {upcomingItems.length === 0 ? (
              <div
                className="py-8 text-center text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                No renewals or SSL expiries due in the next 90 days.
              </div>
            ) : (
              upcomingItems.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="flex items-center justify-between gap-3 px-3 py-2 row-hover transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-mono text-[9px] uppercase px-1 py-0.5 rounded font-semibold"
                        style={{
                          backgroundColor:
                            item.kind === "ssl"
                              ? "var(--warn-soft)"
                              : "var(--accent-soft)",
                          color:
                            item.kind === "ssl"
                              ? "var(--warn-text)"
                              : "var(--accent-text)",
                        }}
                      >
                        {item.kind}
                      </span>
                      <span className="text-xs font-medium truncate">
                        {item.title}
                      </span>
                    </div>
                    <div
                      className="text-[11px] truncate mt-0.5"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {item.subtitle} · {item.dateStr}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className="font-mono text-[11px] tabular-nums"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {item.meta}
                    </span>
                    <RenewalUrgencyBadge
                      days={item.daysLeft}
                      warnDays={
                        item.kind === "ssl"
                          ? data?.settings.ssl_warn_days ?? 30
                          : data?.settings.renewal_warn_days ?? 30
                      }
                    />
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        {/* Cost Breakdown Chart */}
        <section className="surface-card rounded-lg overflow-hidden">
          <div
            className="flex items-center justify-between px-3 py-2.5 border-b"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center gap-2">
              <CreditCard className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
              <h2
                className="text-xs font-semibold uppercase tracking-tight"
                style={{ color: "var(--text-secondary)" }}
              >
                Monthly Cost Breakdown
              </h2>
            </div>
            <div
              className="inline-flex rounded p-0.5 text-[10px]"
              style={{ backgroundColor: "var(--bg-elevated)" }}
            >
              <button
                type="button"
                onClick={() => setCostView("category")}
                className="px-2 py-0.5 rounded font-medium cursor-pointer"
                style={{
                  backgroundColor:
                    costView === "category" ? "var(--bg-hover)" : "transparent",
                  color:
                    costView === "category"
                      ? "var(--text-primary)"
                      : "var(--text-muted)",
                }}
              >
                Category
              </button>
              <button
                type="button"
                onClick={() => setCostView("provider")}
                className="px-2 py-0.5 rounded font-medium cursor-pointer"
                style={{
                  backgroundColor:
                    costView === "provider" ? "var(--bg-hover)" : "transparent",
                  color:
                    costView === "provider"
                      ? "var(--text-primary)"
                      : "var(--text-muted)",
                }}
              >
                Provider
              </button>
            </div>
          </div>
          <div className="p-3">
            <CostChart data={costData} currency={data?.chartCurrency ?? currency} height={205} />
            {(kpis?.monthlyCosts.length ?? 0) > 1 && (
              <p className="text-[10px] mt-1" style={{ color: "var(--text-muted)" }}>
                Chart shows {data?.chartCurrency} costs only
              </p>
            )}
            <div
              className="flex items-center justify-between pt-2.5 mt-2 border-t text-[11px] font-mono tabular-nums"
              style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
            >
              <span>Normalized active recurring</span>
              <span>
                {formatCurrencyTotals(kpis?.monthlyCosts ?? [], currency)}/mo ·{" "}
                {formatCurrencyTotals(kpis?.monthlyCosts ?? [], currency, 12)}/yr
              </span>
            </div>
          </div>
        </section>
      </div>

      <ProjectModal
        open={modalOpen}
        project={editingProject}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          toast(
            editingProject ? "Project updated" : "Project added to fleet",
            "success"
          );
          loadSummary();
        }}
      />
    </AppShell>
  );
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  accent?: string;
}) {
  return (
    <div className="surface-card rounded-lg px-3 py-2.5">
      <div className="flex items-center justify-between mb-1">
        <span
          className="text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: "var(--text-muted)" }}
        >
          {label}
        </span>
        {icon}
      </div>
      <div
        className="text-lg font-semibold font-mono tabular-nums leading-tight"
        style={{ color: accent || "var(--text-primary)" }}
      >
        {value}
      </div>
      <div
        className="text-[10px] mt-0.5 truncate"
        style={{ color: "var(--text-muted)" }}
      >
        {sub}
      </div>
    </div>
  );
}

function QuickIconLink({
  href,
  title,
  children,
}: {
  href: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      aria-label={title}
      className="p-1 rounded transition-colors hover:opacity-100 opacity-75"
      style={{
        backgroundColor: "var(--bg-elevated)",
        color: "var(--text-secondary)",
      }}
    >
      {children}
    </a>
  );
}
