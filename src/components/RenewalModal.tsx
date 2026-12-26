"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { Project, Renewal } from "@/lib/types";
import { BILLING_CYCLES, RENEWAL_CATEGORIES, toDateInputValue } from "@/lib/format";

interface RenewalModalProps {
  open: boolean;
  renewal?: Renewal | null;
  projects: Project[];
  defaultProjectId?: number | null;
  defaultCurrency?: string;
  onClose: () => void;
  onSaved: (renewal: Renewal) => void;
}

export function RenewalModal({
  open,
  renewal,
  projects,
  defaultProjectId = null,
  defaultCurrency = "USD",
  onClose,
  onSaved,
}: RenewalModalProps) {
  const isEdit = Boolean(renewal);
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState<string>("");
  const [category, setCategory] = useState<Renewal["category"]>("hosting");
  const [provider, setProvider] = useState("");
  const [accountLabel, setAccountLabel] = useState("");
  const [costAmount, setCostAmount] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [billingCycle, setBillingCycle] = useState<Renewal["billing_cycle"]>("monthly");
  const [nextRenewalDate, setNextRenewalDate] = useState("");
  const [autoRenew, setAutoRenew] = useState(true);
  const [status, setStatus] = useState<Renewal["status"]>("active");
  const [portalUrl, setPortalUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (renewal) {
      setTitle(renewal.title);
      setProjectId(renewal.project_id ? String(renewal.project_id) : "");
      setCategory(renewal.category);
      setProvider(renewal.provider ?? "");
      setAccountLabel(renewal.account_label ?? "");
      setCostAmount(String(renewal.cost_amount));
      setCurrency(renewal.currency);
      setBillingCycle(renewal.billing_cycle);
      setNextRenewalDate(renewal.next_renewal_date);
      setAutoRenew(renewal.auto_renew);
      setStatus(renewal.status);
      setPortalUrl(renewal.portal_url ?? "");
      setNotes(renewal.notes ?? "");
    } else {
      setTitle("");
      setProjectId(defaultProjectId ? String(defaultProjectId) : "");
      setCategory("hosting");
      setProvider("");
      setAccountLabel("");
      setCostAmount("");
      setCurrency(defaultCurrency);
      setBillingCycle("monthly");
      setNextRenewalDate(toDateInputValue(new Date(Date.now() + 30 * 86_400_000)));
      setAutoRenew(true);
      setStatus("active");
      setPortalUrl("");
      setNotes("");
    }
  }, [open, renewal, defaultProjectId, defaultCurrency]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const payload = {
      title: title.trim(),
      project_id: projectId ? Number(projectId) : null,
      category,
      provider: provider.trim() || null,
      account_label: accountLabel.trim() || null,
      cost_amount: Number(costAmount || 0),
      currency: currency.trim().toUpperCase() || "USD",
      billing_cycle: billingCycle,
      next_renewal_date: nextRenewalDate,
      auto_renew: autoRenew,
      status,
      portal_url: portalUrl.trim() || null,
      notes: notes.trim() || null,
    };

    try {
      const res = await fetch(isEdit ? `/api/renewals/${renewal!.id}` : "/api/renewals", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { renewal?: Renewal; error?: string };
      if (!res.ok || !json.renewal) {
        setError(json.error || "Failed to save renewal");
        setSaving(false);
        return;
      }
      onSaved(json.renewal);
      onClose();
    } catch {
      setError("Network error while saving renewal");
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
        className="w-full max-w-xl rounded-xl shadow-2xl overflow-hidden my-auto"
        style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-strong)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <h2 className="text-sm font-semibold">
            {isEdit ? "Edit Renewal / Cost" : "Add Renewal or Hosting Cost"}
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

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="sm:col-span-2 block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Title *
              </span>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="example.com Domain Renewal"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
              />
            </label>

            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Category
              </span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Renewal["category"])}
                className="input-field w-full rounded-md px-2 py-1.5 text-xs"
              >
                {RENEWAL_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Linked Project
              </span>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="input-field w-full rounded-md px-2 py-1.5 text-xs"
              >
                <option value="">Shared / Account-wide</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Provider / Registrar
              </span>
              <input
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="Cloudflare, Vercel, AWS..."
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
              />
            </label>

            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Account / Workspace Label
              </span>
              <input
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
                placeholder="main-org"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Cost *
              </span>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                value={costAmount}
                onChange={(e) => setCostAmount(e.target.value)}
                placeholder="20.00"
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Currency
              </span>
              <input
                maxLength={3}
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono uppercase"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Billing Cycle
              </span>
              <select
                value={billingCycle}
                onChange={(e) => setBillingCycle(e.target.value as Renewal["billing_cycle"])}
                className="input-field w-full rounded-md px-2 py-1.5 text-xs"
              >
                {BILLING_CYCLES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Next Renewal Date *
              </span>
              <input
                required
                type="date"
                value={nextRenewalDate}
                onChange={(e) => setNextRenewalDate(e.target.value)}
                className="input-field w-full rounded-md px-2 py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Status
              </span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Renewal["status"])}
                className="input-field w-full rounded-md px-2 py-1.5 text-xs"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs pb-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoRenew}
                onChange={(e) => setAutoRenew(e.target.checked)}
              />
              Auto-renew enabled
            </label>
          </div>

          <label className="block">
            <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
              Billing Portal URL
            </span>
            <input
              value={portalUrl}
              onChange={(e) => setPortalUrl(e.target.value)}
              placeholder="https://dash.cloudflare.com"
              className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
            />
          </label>

          <label className="block">
            <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
              Notes
            </span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Payment card suffix, invoice notes..."
              className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
            />
          </label>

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
              {saving ? "Saving..." : isEdit ? "Save Changes" : "Add Renewal"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
