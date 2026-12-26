"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  ExternalLink,
  GitBranch,
  LayoutGrid,
  List,
  Pin,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  Wrench,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { EnvBadge, SslBadge, StatusPill, TypeBadge } from "./StatusBadge";
import { ProjectModal } from "./ProjectModal";
import { useToast } from "./Toast";
import { apiFetch } from "@/lib/api-client";
import { formatCurrencyTotals, formatLatency, formatUrlHost } from "@/lib/format";
import type { AlertOutcome, AppSettings, Project } from "@/lib/types";

export function ProjectsClient({ username }: { username: string }) {
  const { toast, toastAlerts } = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"grid" | "table">("grid");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [envFilter, setEnvFilter] = useState("all");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [checkingAll, setCheckingAll] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);

  const load = useCallback(async () => {
    try {
      const [projRes, setRes] = await Promise.all([
        apiFetch("/api/projects", { cache: "no-store" }),
        apiFetch("/api/settings", { cache: "no-store" }),
      ]);
      const projJson = (await projRes.json()) as { projects?: Project[] };
      const setJson = (await setRes.json()) as { settings?: AppSettings };
      setProjects(projJson.projects ?? []);
      if (setJson.settings) setSettings(setJson.settings);
    } catch {
      toast("Failed to load projects", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (typeFilter !== "all" && p.type !== typeFilter) return false;
      if (envFilter !== "all" && p.environment !== envFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q) ||
        (p.primary_url ?? "").toLowerCase().includes(q) ||
        (p.provider ?? "").toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [projects, query, typeFilter, envFilter]);

  const runCheck = async (ids?: number[]) => {
    setCheckingAll(true);
    try {
      const res = await apiFetch("/api/checks/run-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ids ? { projectIds: ids } : {}),
      });
      const json = (await res.json()) as { checked: number; alerts?: AlertOutcome };
      toast(`Checked ${json.checked} project${json.checked === 1 ? "" : "s"}`, "success");
      toastAlerts(json.alerts);
      setSelected(new Set());
      await load();
    } catch {
      toast("Health check failed", "error");
    } finally {
      setCheckingAll(false);
    }
  };

  const togglePin = async (p: Project) => {
    const res = await apiFetch(`/api/projects/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_pinned: !p.is_pinned }),
    });
    if (res.ok) {
      toast(p.is_pinned ? `Unpinned ${p.name}` : `Pinned ${p.name}`, "info");
      load();
    }
  };

  const deleteProject = async (p: Project) => {
    if (!confirm(`Delete "${p.name}" and its check history?`)) return;
    const res = await apiFetch(`/api/projects/${p.id}`, { method: "DELETE" });
    if (res.ok) {
      toast(`Deleted ${p.name}`, "success");
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(p.id);
        return next;
      });
      load();
    } else {
      toast("Could not delete project", "error");
    }
  };

  const toggleSelect = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const upCount = projects.filter(
    (p) => p.status_manual !== "archived" && p.last_status === "up"
  ).length;
  const activeCount = projects.filter((p) => p.status_manual !== "archived").length;

  return (
    <AppShell
      title="Projects"
      subtitle="Full directory of websites, apps, APIs, repos, and quick links"
      projects={projects}
      upCount={upCount}
      totalCount={activeCount}
      checkingAll={checkingAll}
      onCheckAll={() => runCheck()}
      onAddProject={() => {
        setEditing(null);
        setModalOpen(true);
      }}
      username={username}
    >
      {/* Toolbar */}
      <div className="surface-card rounded-lg p-2.5 mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects, URLs, tags..."
              className="input-field rounded-md pl-8 pr-2.5 py-1.5 text-xs w-56 sm:w-64"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="input-field rounded-md px-2 py-1.5 text-xs"
          >
            <option value="all">All types</option>
            <option value="website">Website</option>
            <option value="web-app">Web App</option>
            <option value="api">API</option>
            <option value="mobile-app">Mobile App</option>
            <option value="tool">Tool</option>
          </select>
          <select
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value)}
            className="input-field rounded-md px-2 py-1.5 text-xs"
          >
            <option value="all">All environments</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="development">Development</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          {selected.size > 0 && (
            <button
              type="button"
              onClick={() => runCheck(Array.from(selected))}
              disabled={checkingAll}
              className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${checkingAll ? "animate-spin" : ""}`} />
              Check Selected ({selected.size})
            </button>
          )}
          <div
            className="inline-flex rounded-md p-0.5"
            style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-subtle)" }}
          >
            <button
              type="button"
              onClick={() => setView("grid")}
              className="p-1.5 rounded cursor-pointer"
              style={{
                backgroundColor: view === "grid" ? "var(--bg-hover)" : "transparent",
                color: view === "grid" ? "var(--text-primary)" : "var(--text-muted)",
              }}
              aria-label="Card grid view"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className="p-1.5 rounded cursor-pointer"
              style={{
                backgroundColor: view === "table" ? "var(--bg-hover)" : "transparent",
                color: view === "table" ? "var(--text-primary)" : "var(--text-muted)",
              }}
              aria-label="Compact table view"
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs" style={{ color: "var(--text-muted)" }}>
          Loading projects...
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card rounded-lg py-12 text-center">
          <p className="text-xs mb-3" style={{ color: "var(--text-muted)" }}>
            {projects.length === 0
              ? "No websites or apps registered yet."
              : "No projects match your filters."}
          </p>
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className="btn-primary rounded-md px-3 py-1.5 text-xs cursor-pointer"
          >
            Add Website or App
          </button>
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((p) => (
            <article
              key={p.id}
              className="surface-card rounded-lg p-3.5 flex flex-col justify-between gap-3 transition-colors hover:border-[var(--border-strong)]"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={selected.has(p.id)}
                      onChange={() => toggleSelect(p.id)}
                      className="shrink-0"
                      aria-label={`Select ${p.name}`}
                    />
                    <Link
                      href={`/projects/${p.id}`}
                      className="text-sm font-semibold truncate hover:underline"
                    >
                      {p.name}
                    </Link>
                  </div>
                  <StatusPill status={p.last_status} compact />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 mb-2">
                  <TypeBadge type={p.type} />
                  <EnvBadge env={p.environment} />
                  {p.provider && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                      style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-secondary)" }}
                    >
                      {p.provider}
                    </span>
                  )}
                  {p.ssl_days_left !== null && (
                    <SslBadge
                      daysLeft={p.ssl_days_left}
                      warnDays={settings?.ssl_warn_days ?? 30}
                    />
                  )}
                </div>

                {p.primary_url && (
                  <a
                    href={p.primary_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-mono hover:underline truncate max-w-full"
                    style={{ color: "var(--accent-text)" }}
                  >
                    <span className="truncate">{formatUrlHost(p.primary_url)}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                )}

                {p.description && (
                  <p
                    className="text-[11px] mt-1.5 line-clamp-2 leading-relaxed"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {p.description}
                  </p>
                )}

                {p.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {p.tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[10px] font-mono px-1.5 py-0.5 rounded"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          color: "var(--text-muted)",
                        }}
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div
                className="pt-2.5 border-t flex items-center justify-between gap-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center gap-1">
                  {p.repo_url && (
                    <LinkChip href={p.repo_url} icon={<GitBranch className="h-3 w-3" />} label="Repo" />
                  )}
                  {p.admin_url && (
                    <LinkChip href={p.admin_url} icon={<Wrench className="h-3 w-3" />} label="Admin" />
                  )}
                  {p.docs_url && (
                    <LinkChip href={p.docs_url} icon={<BookOpen className="h-3 w-3" />} label="Docs" />
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <Link
                    href={`/projects/${p.id}`}
                    className="btn-ghost inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium"
                    style={{ color: "var(--accent-text)" }}
                    title="Open project details & analytics"
                  >
                    <span>Open View</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => togglePin(p)}
                    className="p-1 rounded hover:opacity-80 cursor-pointer"
                    style={{ color: p.is_pinned ? "var(--accent)" : "var(--text-muted)" }}
                    title={p.is_pinned ? "Unpin" : "Pin to top"}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(p);
                      setModalOpen(true);
                    }}
                    className="p-1 rounded hover:opacity-80 cursor-pointer"
                    style={{ color: "var(--text-secondary)" }}
                    title="Edit"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteProject(p)}
                    className="p-1 rounded hover:opacity-80 cursor-pointer"
                    style={{ color: "var(--down-text)" }}
                    title="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="surface-card rounded-lg overflow-hidden">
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
                  <th className="py-2 pl-3 pr-1 w-8"></th>
                  <th className="py-2 px-2">Name</th>
                  <th className="py-2 px-2">Status</th>
                  <th className="py-2 px-2">Provider</th>
                  <th className="py-2 px-2 hidden md:table-cell">Stack</th>
                  <th className="py-2 px-2 text-right">Latency</th>
                  <th className="py-2 px-2 text-right">Cost/mo</th>
                  <th className="py-2 pl-2 pr-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y text-xs" style={{ borderColor: "var(--border-subtle)" }}>
                {filtered.map((p) => (
                  <tr key={p.id} className="row-hover">
                    <td className="py-2 pl-3 pr-1">
                      <input
                        type="checkbox"
                        checked={selected.has(p.id)}
                        onChange={() => toggleSelect(p.id)}
                      />
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-1.5">
                        <Link href={`/projects/${p.id}`} className="font-medium hover:underline">
                          {p.name}
                        </Link>
                        <TypeBadge type={p.type} />
                        <EnvBadge env={p.environment} />
                      </div>
                      <div className="text-[11px] font-mono" style={{ color: "var(--text-muted)" }}>
                        {formatUrlHost(p.primary_url)}
                      </div>
                    </td>
                    <td className="py-2 px-2">
                      <StatusPill status={p.last_status} compact />
                    </td>
                    <td className="py-2 px-2 text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      {p.provider || "—"}
                    </td>
                    <td className="py-2 px-2 text-[11px] hidden md:table-cell" style={{ color: "var(--text-muted)" }}>
                      {p.tech_stack || "—"}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-[11px] tabular-nums">
                      {formatLatency(p.last_latency_ms)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-[11px] tabular-nums">
                      {p.monthly_costs?.length
                        ? formatCurrencyTotals(p.monthly_costs, settings?.currency || "USD")
                        : "—"}
                    </td>
                    <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          href={`/projects/${p.id}`}
                          className="btn-ghost inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium"
                          style={{ color: "var(--accent-text)" }}
                          title="Open project details & analytics"
                        >
                          <span>Open View</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(p);
                            setModalOpen(true);
                          }}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                          style={{ color: "var(--text-secondary)" }}
                          title="Edit"
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteProject(p)}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                          style={{ color: "var(--down-text)" }}
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ProjectModal
        open={modalOpen}
        project={editing}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          toast(editing ? "Project updated" : "Project created", "success");
          load();
        }}
      />
    </AppShell>
  );
}

function LinkChip({
  href,
  icon,
  label,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[10px] font-medium hover:opacity-100 opacity-85"
      style={{
        backgroundColor: "var(--bg-elevated)",
        border: "1px solid var(--border-subtle)",
        color: "var(--text-secondary)",
      }}
    >
      {icon}
      {label}
    </a>
  );
}
