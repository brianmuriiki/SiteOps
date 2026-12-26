"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  CalendarClock,
  ExternalLink,
  GitBranch,
  Link2,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Trash2,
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
import { LatencyAreaChart, type LatencyPoint } from "./LatencyChart";
import { ProjectModal } from "./ProjectModal";
import { RenewalModal } from "./RenewalModal";
import { useToast } from "./Toast";
import { apiFetch } from "@/lib/api-client";
import {
  billingCycleLabel,
  formatCurrency,
  formatCurrencyTotals,
  formatLatency,
  formatRelativeTime,
  formatShortDate,
} from "@/lib/format";
import {
  type AlertOutcome,
  daysUntilDate,
  monthlyCostsByCurrency,
  type AppSettings,
  type HealthCheck,
  type Project,
  type Renewal,
} from "@/lib/types";

interface DetailResponse {
  project: Project;
  checks: HealthCheck[];
  latencyHistory: LatencyPoint[];
  renewals: Renewal[];
}

export function ProjectDetailClient({
  projectId,
  username,
}: {
  projectId: number;
  username: string;
}) {
  const router = useRouter();
  const { toast, toastAlerts } = useToast();
  const [data, setData] = useState<DetailResponse | null>(null);
  const [allProjects, setAllProjects] = useState<Project[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [range, setRange] = useState<"24h" | "7d" | "30d">("7d");
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [renewalOpen, setRenewalOpen] = useState(false);
  const [editingRenewal, setEditingRenewal] = useState<Renewal | null>(null);

  const load = useCallback(async () => {
    try {
      const [detailRes, listRes, setRes] = await Promise.all([
        apiFetch(`/api/projects/${projectId}?range=${range}`, { cache: "no-store" }),
        apiFetch("/api/projects", { cache: "no-store" }),
        apiFetch("/api/settings", { cache: "no-store" }),
      ]);
      if (detailRes.status === 404) {
        toast("Project not found", "error");
        router.push("/projects");
        return;
      }
      const detailJson = (await detailRes.json()) as DetailResponse;
      const listJson = (await listRes.json()) as { projects?: Project[] };
      const setJson = (await setRes.json()) as { settings?: AppSettings };
      setData(detailJson);
      setAllProjects(listJson.projects ?? []);
      if (setJson.settings) setSettings(setJson.settings);
    } catch {
      toast("Failed to load project details", "error");
    } finally {
      setLoading(false);
    }
  }, [projectId, range, router, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/check`, {
        method: "POST",
      });
      const json = (await res.json()) as {
        error?: string;
        result?: { status: string; latency_ms: number | null };
        alerts?: AlertOutcome;
      };
      if (!res.ok) {
        toast(json.error || "Check failed", "error");
      } else {
        toast(
          `Status: ${json.result?.status.toUpperCase()} (${formatLatency(
            json.result?.latency_ms
          )})`,
          json.result?.status === "down" ? "error" : "success"
        );
        toastAlerts(json.alerts);
      }
      await load();
    } catch {
      toast("Check request failed", "error");
    } finally {
      setChecking(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!data) return;
    if (!confirm(`Delete "${data.project.name}" and all check history?`)) return;
    const res = await apiFetch(`/api/projects/${projectId}`, { method: "DELETE" });
    if (res.ok) {
      toast("Project deleted", "success");
      router.push("/projects");
    }
  };

  const handleDeleteRenewal = async (r: Renewal) => {
    if (!confirm(`Delete renewal "${r.title}"?`)) return;
    const res = await apiFetch(`/api/renewals/${r.id}`, { method: "DELETE" });
    if (res.ok) {
      toast("Renewal removed", "success");
      load();
    }
  };

  const p = data?.project;
  const monthlyCosts = monthlyCostsByCurrency(data?.renewals ?? []);

  return (
    <AppShell
      title={p?.name || "Project Detail"}
      subtitle={p?.description || p?.primary_url || undefined}
      projects={allProjects}
      username={username}
      headerActions={
        p && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCheck}
              disabled={checking || (!p.primary_url && !p.health_url)}
              className="btn-primary inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${checking ? "animate-spin" : ""}`} />
              {checking ? "Checking..." : "Run Check"}
            </button>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="btn-ghost inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] cursor-pointer"
            >
              <Settings2 className="h-3 w-3" />
              <span className="hidden sm:inline">Edit</span>
            </button>
            <button
              type="button"
              onClick={handleDeleteProject}
              className="btn-ghost inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] cursor-pointer"
              style={{ color: "var(--down-text)" }}
              title="Delete project"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      }
    >
      <div className="mb-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-[11px] hover:underline"
          style={{ color: "var(--text-secondary)" }}
        >
          <ArrowLeft className="h-3 w-3" /> Back to overview
        </Link>
      </div>

      {loading || !p ? (
        <div className="py-16 text-center text-xs" style={{ color: "var(--text-muted)" }}>
          Loading project...
        </div>
      ) : (
        <div className="space-y-4">
          {/* Status Summary Bar */}
          <div className="surface-card rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={p.last_status} />
                <TypeBadge type={p.type} />
                <EnvBadge env={p.environment} />
                {p.provider && (
                  <span
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded"
                    style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-secondary)" }}
                  >
                    {p.provider}
                  </span>
                )}
                {p.tech_stack && (
                  <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                    {p.tech_stack}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {p.primary_url && (
                  <QuickPill href={p.primary_url} icon={<ExternalLink className="h-3 w-3" />}>
                    Open Site
                  </QuickPill>
                )}
                {p.repo_url && (
                  <QuickPill href={p.repo_url} icon={<GitBranch className="h-3 w-3" />}>
                    Repository
                  </QuickPill>
                )}
                {p.admin_url && (
                  <QuickPill href={p.admin_url} icon={<Wrench className="h-3 w-3" />}>
                    Admin Panel
                  </QuickPill>
                )}
                {p.docs_url && (
                  <QuickPill href={p.docs_url} icon={<BookOpen className="h-3 w-3" />}>
                    Docs
                  </QuickPill>
                )}
                {(p.links ?? []).map((lnk) => (
                  <QuickPill key={lnk.id} href={lnk.url} icon={<Link2 className="h-3 w-3" />}>
                    {lnk.label}
                  </QuickPill>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-right font-mono tabular-nums">
              <div>
                <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>
                  24h Uptime
                </div>
                <div className="text-sm font-semibold">
                  {p.uptime_24h !== null ? `${p.uptime_24h.toFixed(1)}%` : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>
                  Latency
                </div>
                <div className="text-sm font-semibold">
                  {formatLatency(p.last_latency_ms)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>
                  HTTP Code
                </div>
                <div className="text-sm font-semibold">{p.last_http_status ?? "—"}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>
                  Monthly Cost
                </div>
                <div className="text-sm font-semibold">
                  {monthlyCosts.length > 0
                    ? formatCurrencyTotals(monthlyCosts, settings?.currency || "USD")
                    : "—"}
                </div>
              </div>
            </div>
          </div>

          {p.last_error && (
            <div
              className="rounded-lg px-3 py-2 text-xs font-mono"
              style={{
                backgroundColor: p.last_status === "down" ? "var(--down-soft)" : "var(--warn-soft)",
                color: p.last_status === "down" ? "var(--down-text)" : "var(--warn-text)",
                border: `1px solid ${p.last_status === "down" ? "var(--down)" : "var(--warn)"}`,
              }}
            >
              Latest check issue: {p.last_error} ({formatRelativeTime(p.last_checked_at)})
            </div>
          )}

          {/* Latency Chart + SSL Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <section className="surface-card rounded-lg lg:col-span-2 overflow-hidden">
              <div
                className="flex items-center justify-between px-3.5 py-2.5 border-b"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                  Response Latency
                </h2>
                <div className="inline-flex rounded p-0.5 text-[10px]" style={{ backgroundColor: "var(--bg-elevated)" }}>
                  {(["24h", "7d", "30d"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRange(r)}
                      className="px-2 py-0.5 rounded font-mono cursor-pointer"
                      style={{
                        backgroundColor: range === r ? "var(--bg-hover)" : "transparent",
                        color: range === r ? "var(--text-primary)" : "var(--text-muted)",
                      }}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div className="p-3">
                <LatencyAreaChart points={data?.latencyHistory ?? []} height={225} />
              </div>
            </section>

            <section className="surface-card rounded-lg overflow-hidden flex flex-col">
              <div
                className="flex items-center gap-2 px-3.5 py-2.5 border-b"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <ShieldCheck className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                  SSL & Monitor Config
                </h2>
              </div>
              <div className="p-3.5 space-y-2.5 text-xs flex-1">
                <InfoRow label="SSL Status">
                  <SslBadge
                    daysLeft={p.ssl_days_left}
                    warnDays={settings?.ssl_warn_days ?? 30}
                  />
                </InfoRow>
                <InfoRow label="Issuer">
                  <span className="font-mono text-[11px]">{p.ssl_issuer || "—"}</span>
                </InfoRow>
                <InfoRow label="Valid Until">
                  <span className="font-mono text-[11px]">{formatShortDate(p.ssl_valid_to)}</span>
                </InfoRow>
                <InfoRow label="Health Endpoint">
                  <span className="font-mono text-[10px] truncate max-w-[170px]" title={p.health_url || p.primary_url || ""}>
                    {p.health_url || p.primary_url || "—"}
                  </span>
                </InfoRow>
                <InfoRow label="Expected HTTP">
                  <span className="font-mono text-[11px]">
                    {p.expected_status ?? "2xx–3xx"}
                  </span>
                </InfoRow>
                <InfoRow label="Auto Checks">
                  <span className="font-mono text-[11px]">
                    {p.check_enabled ? "Enabled" : "Paused"}
                  </span>
                </InfoRow>
                <InfoRow label="Last Checked">
                  <span className="font-mono text-[11px]">
                    {formatRelativeTime(p.last_checked_at)}
                  </span>
                </InfoRow>
              </div>
            </section>
          </div>

          {/* Linked Renewals + Notes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="surface-card rounded-lg overflow-hidden">
              <div
                className="flex items-center justify-between px-3.5 py-2.5 border-b"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                  <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                    Linked Renewals & Costs
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingRenewal(null);
                    setRenewalOpen(true);
                  }}
                  className="btn-ghost inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Add Cost
                </button>
              </div>
              <div className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {(data?.renewals ?? []).length === 0 ? (
                  <div className="py-8 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                    No hosting or domain costs linked to this project.
                  </div>
                ) : (
                  (data?.renewals ?? []).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 row-hover"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{r.title}</div>
                        <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                          {r.provider || r.category} · Due {formatShortDate(r.next_renewal_date)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[11px] tabular-nums">
                          {formatCurrency(r.cost_amount, r.currency)}
                          {billingCycleLabel(r.billing_cycle)}
                        </span>
                        <RenewalUrgencyBadge
                          days={daysUntilDate(r.next_renewal_date)}
                          warnDays={settings?.renewal_warn_days ?? 30}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRenewal(r);
                            setRenewalOpen(true);
                          }}
                          className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                        >
                          <Settings2 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRenewal(r)}
                          className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                          style={{ color: "var(--down-text)" }}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="surface-card rounded-lg overflow-hidden">
              <div
                className="flex items-center justify-between px-3.5 py-2.5 border-b"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                  Operational Notes
                </h2>
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="text-[11px] hover:underline cursor-pointer"
                  style={{ color: "var(--accent-text)" }}
                >
                  Edit
                </button>
              </div>
              <div className="p-3.5 text-xs whitespace-pre-wrap leading-relaxed" style={{ color: p.notes ? "var(--text-secondary)" : "var(--text-muted)" }}>
                {p.notes || "No operational notes saved yet. Add deploy steps, runbook reminders, or DNS details."}
              </div>
            </section>
          </div>

          {/* Check History Log */}
          <section className="surface-card rounded-lg overflow-hidden">
            <div
              className="flex items-center justify-between px-3.5 py-2.5 border-b"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                Recent Health Checks
              </h2>
              <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                Showing last {Math.min(25, (data?.checks ?? []).length)} checks
              </span>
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
                    <th className="py-2 pl-3.5 pr-2">Timestamp</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2 text-right">HTTP</th>
                    <th className="py-2 px-2 text-right">Latency</th>
                    <th className="py-2 px-2 text-right">SSL Days</th>
                    <th className="py-2 pl-2 pr-3.5">Error / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {(data?.checks ?? []).slice(0, 25).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                        No health check logs in this range yet.
                      </td>
                    </tr>
                  ) : (
                    (data?.checks ?? []).slice(0, 25).map((c) => (
                      <tr key={c.id} className="row-hover">
                        <td className="py-1.5 pl-3.5 pr-2 font-mono text-[11px] whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                          {new Date(c.checked_at).toLocaleString()}
                        </td>
                        <td className="py-1.5 px-2">
                          <StatusPill status={c.status} compact />
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-[11px] tabular-nums">
                          {c.http_status ?? "—"}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-[11px] tabular-nums">
                          {formatLatency(c.latency_ms)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-[11px] tabular-nums">
                          {c.ssl_days_left ?? "—"}
                        </td>
                        <td className="py-1.5 pl-2 pr-3.5 text-[11px] truncate max-w-xs" style={{ color: c.error_message ? "var(--down-text)" : "var(--text-muted)" }}>
                          {c.error_message || "OK"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      <ProjectModal
        open={editOpen}
        project={p ?? null}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          toast("Project updated", "success");
          load();
        }}
      />

      <RenewalModal
        open={renewalOpen}
        renewal={editingRenewal}
        projects={allProjects}
        defaultProjectId={projectId}
        defaultCurrency={settings?.currency || "USD"}
        onClose={() => setRenewalOpen(false)}
        onSaved={() => {
          toast(editingRenewal ? "Renewal updated" : "Renewal added", "success");
          load();
        }}
      />
    </AppShell>
  );
}

function QuickPill({
  href,
  icon,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium"
    >
      {icon}
      <span>{children}</span>
    </a>
  );
}

function InfoRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span style={{ color: "var(--text-muted)" }}>{label}</span>
      <div>{children}</div>
    </div>
  );
}
