"use client";

import React, { useEffect, useState } from "react";
import { X, Plus, Trash2 } from "lucide-react";
import type { LinkCategory, Project } from "@/lib/types";
import { ENVIRONMENTS, LINK_CATEGORIES, PROJECT_TYPES } from "@/lib/format";

interface LinkDraft {
  label: string;
  url: string;
  category: LinkCategory;
}

interface ProjectModalProps {
  open: boolean;
  project?: Project | null;
  onClose: () => void;
  onSaved: (project: Project) => void;
}

export function ProjectModal({ open, project, onClose, onSaved }: ProjectModalProps) {
  const isEdit = Boolean(project);
  const [name, setName] = useState("");
  const [type, setType] = useState<Project["type"]>("website");
  const [environment, setEnvironment] = useState<Project["environment"]>("production");
  const [statusManual, setStatusManual] = useState<Project["status_manual"]>("active");
  const [primaryUrl, setPrimaryUrl] = useState("");
  const [healthUrl, setHealthUrl] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [docsUrl, setDocsUrl] = useState("");
  const [adminUrl, setAdminUrl] = useState("");
  const [provider, setProvider] = useState("");
  const [techStack, setTechStack] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [expectedStatus, setExpectedStatus] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [checkEnabled, setCheckEnabled] = useState(true);
  const [links, setLinks] = useState<LinkDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (project) {
      setName(project.name);
      setType(project.type);
      setEnvironment(project.environment);
      setStatusManual(project.status_manual);
      setPrimaryUrl(project.primary_url ?? "");
      setHealthUrl(project.health_url ?? "");
      setRepoUrl(project.repo_url ?? "");
      setDocsUrl(project.docs_url ?? "");
      setAdminUrl(project.admin_url ?? "");
      setProvider(project.provider ?? "");
      setTechStack(project.tech_stack ?? "");
      setTagsInput(project.tags.join(", "));
      setDescription(project.description ?? "");
      setNotes(project.notes ?? "");
      setExpectedStatus(project.expected_status ? String(project.expected_status) : "");
      setIsPinned(project.is_pinned);
      setCheckEnabled(project.check_enabled);
      setLinks(
        (project.links ?? []).map((l) => ({
          label: l.label,
          url: l.url,
          category: l.category,
        }))
      );
    } else {
      setName("");
      setType("website");
      setEnvironment("production");
      setStatusManual("active");
      setPrimaryUrl("");
      setHealthUrl("");
      setRepoUrl("");
      setDocsUrl("");
      setAdminUrl("");
      setProvider("");
      setTechStack("");
      setTagsInput("");
      setDescription("");
      setNotes("");
      setExpectedStatus("");
      setIsPinned(false);
      setCheckEnabled(true);
      setLinks([]);
    }
  }, [open, project]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const payload = {
      name: name.trim(),
      type,
      environment,
      status_manual: statusManual,
      primary_url: primaryUrl.trim() || null,
      health_url: healthUrl.trim() || null,
      repo_url: repoUrl.trim() || null,
      docs_url: docsUrl.trim() || null,
      admin_url: adminUrl.trim() || null,
      provider: provider.trim() || null,
      tech_stack: techStack.trim() || null,
      tags: tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      description: description.trim() || null,
      notes: notes.trim() || null,
      expected_status: expectedStatus.trim() ? Number(expectedStatus) : null,
      is_pinned: isPinned,
      check_enabled: checkEnabled,
      links: links
        .filter((l) => l.label.trim() && l.url.trim())
        .map((l, idx) => ({
          label: l.label.trim(),
          url: l.url.trim(),
          category: l.category,
          sort_order: idx,
        })),
    };

    try {
      const res = await fetch(isEdit ? `/api/projects/${project!.id}` : "/api/projects", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { project?: Project; error?: string };
      if (!res.ok || !json.project) {
        setError(json.error || "Failed to save project");
        setSaving(false);
        return;
      }
      onSaved(json.project);
      onClose();
    } catch {
      setError("Network error while saving project");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:p-8"
      style={{ backgroundColor: "rgba(3, 6, 12, 0.72)", backdropFilter: "blur(4px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl shadow-2xl overflow-hidden my-auto"
        style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-strong)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <h2 className="text-sm font-semibold">
            {isEdit ? `Edit ${project?.name}` : "Add Website or App"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:opacity-80 cursor-pointer"
            style={{ color: "var(--text-secondary)" }}
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div
              className="rounded-md px-3 py-2 text-xs"
              style={{
                backgroundColor: "var(--down-soft)",
                color: "var(--down-text)",
                border: "1px solid var(--down)",
              }}
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className="sm:col-span-2 block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Name *
              </span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Acme Marketing Site"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Type
              </span>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as Project["type"])}
                className="input-field w-full rounded-md px-2 py-1.5 text-xs"
              >
                {PROJECT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Environment
              </span>
              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as Project["environment"])}
                className="input-field w-full rounded-md px-2 py-1.5 text-xs"
              >
                {ENVIRONMENTS.map((env) => (
                  <option key={env.value} value={env.value}>
                    {env.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Primary URL
              </span>
              <input
                value={primaryUrl}
                onChange={(e) => setPrimaryUrl(e.target.value)}
                placeholder="https://example.com"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Health Check URL (optional)
              </span>
              <input
                value={healthUrl}
                onChange={(e) => setHealthUrl(e.target.value)}
                placeholder="https://example.com/api/health"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Repository URL
              </span>
              <input
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/user/repo"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Admin Panel URL
              </span>
              <input
                value={adminUrl}
                onChange={(e) => setAdminUrl(e.target.value)}
                placeholder="https://vercel.com/dashboard"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Docs URL
              </span>
              <input
                value={docsUrl}
                onChange={(e) => setDocsUrl(e.target.value)}
                placeholder="https://docs.example.com"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Hosting Provider
              </span>
              <input
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="Vercel, Fly.io, AWS, Self-hosted"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Tech Stack
              </span>
              <input
                value={techStack}
                onChange={(e) => setTechStack(e.target.value)}
                placeholder="Next.js · Postgres"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Tags (comma-separated)
              </span>
              <input
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="client, saas, core"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Lifecycle Status
              </span>
              <select
                value={statusManual}
                onChange={(e) => setStatusManual(e.target.value as Project["status_manual"])}
                className="input-field w-full rounded-md px-2 py-1.5 text-xs"
              >
                <option value="active">Active</option>
                <option value="maintenance">Maintenance</option>
                <option value="archived">Archived</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Expected HTTP Status
              </span>
              <input
                type="number"
                min={100}
                max={599}
                value={expectedStatus}
                onChange={(e) => setExpectedStatus(e.target.value)}
                placeholder="200 (default 2xx–3xx)"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
              />
            </label>
            <label className="flex items-center gap-2 text-xs pb-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={checkEnabled}
                onChange={(e) => setCheckEnabled(e.target.checked)}
                className="rounded"
              />
              Enable uptime & SSL checks
            </label>
            <label className="flex items-center gap-2 text-xs pb-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="rounded"
              />
              Pin to top of dashboard
            </label>
          </div>

          <label className="block">
            <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
              Short Description
            </span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="One-line summary of what this website or app does"
              className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
            />
          </label>

          <label className="block">
            <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
              Operational Notes
            </span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Runbook hints, deploy branch, DNS notes..."
              className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
            />
          </label>

          <div className="pt-2 border-t" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
                Custom Quick Links
              </span>
              <button
                type="button"
                onClick={() =>
                  setLinks((prev) => [...prev, { label: "", url: "", category: "other" }])
                }
                className="btn-ghost inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Add Link
              </button>
            </div>
            {links.length === 0 ? (
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Add shortcuts like Sentry, Grafana, Stripe, Cloudflare DNS, or DB console.
              </p>
            ) : (
              <div className="space-y-2">
                {links.map((lnk, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      placeholder="Label"
                      value={lnk.label}
                      onChange={(e) =>
                        setLinks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item
                          )
                        )
                      }
                      className="input-field col-span-3 rounded px-2 py-1 text-xs"
                    />
                    <input
                      placeholder="https://..."
                      value={lnk.url}
                      onChange={(e) =>
                        setLinks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, url: e.target.value } : item
                          )
                        )
                      }
                      className="input-field col-span-5 rounded px-2 py-1 text-xs font-mono"
                    />
                    <select
                      value={lnk.category}
                      onChange={(e) =>
                        setLinks((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, category: e.target.value as LinkCategory }
                              : item
                          )
                        )
                      }
                      className="input-field col-span-3 rounded px-1.5 py-1 text-xs"
                    >
                      {LINK_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setLinks((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 flex justify-center p-1 rounded hover:opacity-80 cursor-pointer"
                      style={{ color: "var(--down-text)" }}
                      aria-label="Remove link"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div
            className="flex items-center justify-end gap-2 pt-3 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost rounded-md px-3 py-1.5 text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary rounded-md px-3.5 py-1.5 text-xs cursor-pointer"
            >
              {saving ? "Saving..." : isEdit ? "Save Changes" : "Create Project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
