"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, RefreshCw, ShieldAlert } from "lucide-react";
import { AppShell } from "./AppShell";
import { SslBadge, StatusPill } from "./StatusBadge";
import { UptimeStrip } from "./UptimeStrip";
import { LatencyComparisonChart } from "./LatencyChart";
import { useToast } from "./Toast";
import { apiFetch } from "@/lib/api-client";
import {
  formatLatency,
  formatRelativeTime,
  formatShortDate,
  formatUrlHost,
} from "@/lib/format";
import type { AlertOutcome, AppSettings, HealthCheck, Project } from "@/lib/types";

interface MonitoringSummary {
  kpis: {
    upCount: number;
    activeCount: number;
    downCount: number;
    degradedCount: number;
    avgLatencyMs: number | null;
    sslExpiringCount: number;
  };
  settings: AppSettings;
  projects: Project[];
  incidents: HealthCheck[];
}

export function MonitoringClient({ username }: { username: string }) {
  const { toast, toastAlerts } = useToast();
  const [data, setData] = useState<MonitoringSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingAll, setCheckingAll] = useState(false);
  const [autoRefreshSec, setAutoRefreshSec] = useState<number>(0);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/monitoring/summary", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setData((await res.json()) as MonitoringSummary);
    } catch {
      toast("Failed to refresh monitor", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!autoRefreshSec) return;
    const id = setInterval(load, autoRefreshSec * 1000);
    return () => clearInterval(id);
  }, [autoRefreshSec, load]);

  const handleCheckAll = async () => {
    setCheckingAll(true);
    try {
      const res = await apiFetch("/api/checks/run-all", { method: "POST" });
      const json = (await res.json()) as { checked: number; alerts?: AlertOutcome };
      toast(`Checked ${json.checked} endpoint${json.checked === 1 ? "" : "s"}`, "success");
      toastAlerts(json.alerts);
      await load();
    } catch {
      toast("Check sweep failed", "error");
    } finally {
      setCheckingAll(false);
    }
  };

  const sslMatrix = useMemo(() => {
    return (data?.projects ?? [])
      .filter((p) => p.primary_url?.startsWith("https://") || p.ssl_days_left !== null)
      .sort((a, b) => (a.ssl_days_left ?? 9999) - (b.ssl_days_left ?? 9999));
  }, [data]);

  const latencyItems = useMemo(() => {
    return (data?.projects ?? [])
      .filter((p) => p.last_latency_ms !== null)
      .map((p) => ({
        name: p.name.length > 16 ? p.name.slice(0, 14) + "…" : p.name,
        latency: Math.round(p.last_latency_ms ?? 0),
        status: p.last_status,
      }))
      .sort((a, b) => b.latency - a.latency)
      .slice(0, 10);
  }, [data]);

  return (
    <AppShell
      title="Uptime & SSL Monitor"
      subtitle="Live response times, certificate expiry matrix & recent incidents"
      projects={data?.projects}
      upCount={data?.kpis.upCount}
      totalCount={data?.kpis.activeCount}
      checkingAll={checkingAll}
      onCheckAll={handleCheckAll}
      username={username}
      headerActions={
        <select
          value={autoRefreshSec}
          onChange={(e) => setAutoRefreshSec(Number(e.target.value))}
          className="input-field rounded-md px-2 py-1 text-[11px] font-mono"
          aria-label="Auto refresh interval"
        >
          <option value={0}>Auto-refresh: Off</option>
          <option value={15}>Every 15s</option>
          <option value={30}>Every 30s</option>
          <option value={60}>Every 60s</option>
        </select>
      }
    >
      {loading ? (
        <div className="py-12 text-center text-xs" style={{ color: "var(--text-muted)" }}>
          Loading live monitor...
        </div>
      ) : (
        <div className="space-y-4">
          {/* Top Split: Latency Comparison + SSL Expiry */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="surface-card rounded-lg overflow-hidden">
              <div
                className="flex items-center justify-between px-3.5 py-2.5 border-b"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                  Response Latency Comparison
                </h2>
                <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                  Avg: {formatLatency(data?.kpis.avgLatencyMs)}
                </span>
              </div>
              <div className="p-3">
                <LatencyComparisonChart items={latencyItems} height={240} />
              </div>
            </section>

            <section className="surface-card rounded-lg overflow-hidden">
              <div
                className="flex items-center justify-between px-3.5 py-2.5 border-b"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-3.5 w-3.5" style={{ color: "var(--warn)" }} />
                  <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                    SSL Certificate Expiry Matrix
                  </h2>
                </div>
                <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                  Warn ≤ {data?.settings.ssl_warn_days ?? 30}d
                </span>
              </div>
              <div className="overflow-x-auto max-h-[268px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr
                      className="border-b text-[10px] uppercase tracking-wider sticky top-0"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-muted)",
                      }}
                    >
                      <th className="py-2 pl-3 pr-2">Site</th>
                      <th className="py-2 px-2">Issuer</th>
                      <th className="py-2 px-2">Valid Until</th>
                      <th className="py-2 pl-2 pr-3 text-right">Days Left</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {sslMatrix.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                          No HTTPS sites monitored yet.
                        </td>
                      </tr>
                    ) : (
                      sslMatrix.map((p) => (
                        <tr key={p.id} className="row-hover">
                          <td className="py-2 pl-3 pr-2">
                            <Link href={`/projects/${p.id}`} className="font-medium hover:underline">
                              {p.name}
                            </Link>
                            <div className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                              {formatUrlHost(p.primary_url)}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-[11px]" style={{ color: "var(--text-secondary)" }}>
                            {p.ssl_issuer || "—"}
                          </td>
                          <td className="py-2 px-2 font-mono text-[11px]">
                            {formatShortDate(p.ssl_valid_to)}
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right">
                            <SslBadge
                              daysLeft={p.ssl_days_left}
                              warnDays={data?.settings.ssl_warn_days ?? 30}
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Uptime Bars Overview */}
          <section className="surface-card rounded-lg overflow-hidden">
            <div
              className="flex items-center justify-between px-3.5 py-2.5 border-b"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                24-Check Uptime Matrix
              </h2>
              <button
                type="button"
                onClick={handleCheckAll}
                disabled={checkingAll}
                className="btn-ghost inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${checkingAll ? "animate-spin" : ""}`} />
                Run Sweep
              </button>
            </div>
            <div className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
              {(data?.projects ?? []).map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 row-hover"
                >
                  <div className="flex items-center gap-2.5 min-w-[200px]">
                    <StatusPill status={p.last_status} compact />
                    <Link href={`/projects/${p.id}`} className="text-xs font-medium hover:underline">
                      {p.name}
                    </Link>
                  </div>
                  <div className="flex items-center gap-4">
                    <UptimeStrip checks={p.recent_checks} slots={24} />
                    <span className="font-mono text-[11px] tabular-nums w-14 text-right" style={{ color: "var(--text-secondary)" }}>
                      {p.uptime_24h !== null ? `${p.uptime_24h.toFixed(1)}%` : "—"}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums w-16 text-right" style={{ color: "var(--text-muted)" }}>
                      {formatLatency(p.last_latency_ms)}
                    </span>
                    <Link
                      href={`/projects/${p.id}`}
                      className="btn-ghost inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium"
                      style={{ color: "var(--accent-text)" }}
                    >
                      <span>Open View</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Incidents Log */}
          <section className="surface-card rounded-lg overflow-hidden">
            <div
              className="flex items-center gap-2 px-3.5 py-2.5 border-b"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <AlertTriangle className="h-3.5 w-3.5" style={{ color: "var(--down)" }} />
              <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                Recent Incidents & Slow Responses
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr
                    className="border-b text-[10px] uppercase tracking-wider"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--text-muted)",
                    }}
                  >
                    <th className="py-2 pl-3.5 pr-2">When</th>
                    <th className="py-2 px-2">Project</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2 text-right">HTTP</th>
                    <th className="py-2 px-2 text-right">Latency</th>
                    <th className="py-2 pl-2 pr-3.5">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {(data?.incidents ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                        No degraded or down events recorded. Everything looks healthy.
                      </td>
                    </tr>
                  ) : (
                    (data?.incidents ?? []).map((inc) => (
                      <tr key={inc.id} className="row-hover">
                        <td className="py-1.5 pl-3.5 pr-2 font-mono text-[11px] whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                          {formatRelativeTime(inc.checked_at)}
                        </td>
                        <td className="py-1.5 px-2">
                          <Link href={`/projects/${inc.project_id}`} className="font-medium hover:underline">
                            {inc.project_name}
                          </Link>
                        </td>
                        <td className="py-1.5 px-2">
                          <StatusPill status={inc.status} compact />
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-[11px] tabular-nums">
                          {inc.http_status ?? "—"}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-[11px] tabular-nums">
                          {formatLatency(inc.latency_ms)}
                        </td>
                        <td className="py-1.5 pl-2 pr-3.5 text-[11px]" style={{ color: "var(--down-text)" }}>
                          {inc.error_message || "—"}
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
    </AppShell>
  );
}
