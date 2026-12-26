"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Database,
  Download,
  Lock,
  Save,
  Sliders,
  Trash2,
  Upload,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { AiSettingsCard } from "./AiSettingsCard";
import { useTheme } from "./ThemeProvider";
import { useToast } from "./Toast";
import { apiFetch } from "@/lib/api-client";
import { formatRelativeTime } from "@/lib/format";
import { DEFAULT_SETTINGS, type AppSettings, type LastAlert } from "@/lib/types";

export function SettingsClient({ username }: { username: string }) {
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [alertEmailReady, setAlertEmailReady] = useState(true);
  const [sendingTest, setSendingTest] = useState(false);
  const [savedAlertEmail, setSavedAlertEmail] = useState("");
  const [lastAlert, setLastAlert] = useState<LastAlert | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/settings", { cache: "no-store" });
      const json = (await res.json()) as {
        settings?: AppSettings;
        alertEmailReady?: boolean;
        lastAlert?: LastAlert | null;
      };
      if (json.settings) {
        setSettings(json.settings);
        setSavedAlertEmail(json.settings.alert_email);
      }
      setLastAlert(json.lastAlert ?? null);
      setAlertEmailReady(json.alertEmailReady ?? true);
    } catch {
      toast("Failed to load settings", "error");
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiFetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // The theme can also be changed in the sidebar, so save the one on screen
        body: JSON.stringify({ ...settings, theme_default: theme }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        toast(json.error || "Could not save settings", "error");
        return;
      }
      setSavedAlertEmail(settings.alert_email);
      toast("Settings saved", "success");
    } catch {
      toast("Network error saving settings", "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestAlert = async () => {
    setSendingTest(true);
    try {
      const res = await apiFetch("/api/alerts/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: settings.alert_email }),
      });
      const json = (await res.json()) as { error?: string };
      if (res.ok) toast(`Test email sent to ${settings.alert_email}`, "success");
      else toast(json.error || "Test email failed", "error");
    } catch {
      toast("Network error sending test email", "error");
    } finally {
      setSendingTest(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast("New passwords do not match", "error");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await apiFetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast(json.error || "Password update failed", "error");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast("Password updated & other sessions revoked", "success");
    } catch {
      toast("Network error", "error");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await apiFetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
      });
      const json = (await res.json()) as {
        projectsImported?: number;
        renewalsImported?: number;
        projectsSkipped?: number;
        renewalsSkipped?: number;
        invalidProjects?: number;
        invalidRenewals?: number;
        error?: string;
      };
      if (!res.ok) {
        toast(json.error || "Import failed", "error");
      } else {
        await load();
        const rejected =
          (json.invalidProjects ?? 0) + (json.invalidRenewals ?? 0);
        const skipped =
          (json.projectsSkipped ?? 0) + (json.renewalsSkipped ?? 0);
        const details =
          rejected > 0
            ? ` (${rejected} invalid record${rejected === 1 ? "" : "s"} skipped)`
            : skipped > 0
              ? ` (${skipped} existing record${skipped === 1 ? "" : "s"} updated)`
              : "";
        toast(
          `Imported ${json.projectsImported ?? 0} projects & ${json.renewalsImported ?? 0} renewals${details}`,
          rejected > 0 ? "info" : "success"
        );
      }
    } catch {
      toast("Invalid JSON backup file", "error");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleClearData = async () => {
    if (
      !confirm("This permanently deletes ALL projects, checks, and renewals. Continue?")
    ) {
      return;
    }
    const res = await apiFetch("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clear" }),
    });
    if (res.ok) {
      toast("All projects, checks & renewals cleared", "success");
    } else {
      toast("Could not clear data", "error");
    }
  };

  return (
    <AppShell
      title="Settings"
      subtitle="Monitoring defaults, security, backups & data utilities"
      username={username}
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-w-5xl">
        <AiSettingsCard />

        {/* Monitor & Display Defaults */}
        <section className="surface-card rounded-lg overflow-hidden">
          <div
            className="flex items-center gap-2 px-4 py-2.5 border-b"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <Sliders className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
            <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
              Monitoring & Display
            </h2>
          </div>
          <form onSubmit={handleSaveSettings} className="p-4 space-y-3.5">
            <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
              <div>
                <div className="font-medium">Background Auto-Checks</div>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Automatically check enabled sites. On Vercel this needs a scheduled job (see README).
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.auto_check_enabled}
                onChange={(e) =>
                  setSettings({ ...settings, auto_check_enabled: e.target.checked })
                }
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  Interval (minutes)
                </span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={settings.check_interval_minutes}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      check_interval_minutes: Number(e.target.value),
                    })
                  }
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  Request Timeout (ms)
                </span>
                <input
                  type="number"
                  min={1000}
                  max={30000}
                  step={500}
                  value={settings.default_timeout_ms}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      default_timeout_ms: Number(e.target.value),
                    })
                  }
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  Slow Latency Threshold (ms)
                </span>
                <input
                  type="number"
                  min={200}
                  max={15000}
                  step={100}
                  value={settings.degraded_latency_ms}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      degraded_latency_ms: Number(e.target.value),
                    })
                  }
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  Default Currency
                </span>
                <input
                  maxLength={3}
                  value={settings.currency}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      currency: e.target.value.toUpperCase(),
                    })
                  }
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono uppercase"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  SSL Warning Days
                </span>
                <input
                  type="number"
                  min={3}
                  max={180}
                  value={settings.ssl_warn_days}
                  onChange={(e) =>
                    setSettings({ ...settings, ssl_warn_days: Number(e.target.value) })
                  }
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  Renewal Warning Days
                </span>
                <input
                  type="number"
                  min={3}
                  max={180}
                  value={settings.renewal_warn_days}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      renewal_warn_days: Number(e.target.value),
                    })
                  }
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
                />
              </label>
            </div>

            <div>
              <label
                htmlFor="alert-email"
                className="block text-[11px] font-medium mb-1"
                style={{ color: "var(--text-secondary)" }}
              >
                Alert Email
              </label>
              <div className="flex gap-2">
                <input
                  id="alert-email"
                  type="email"
                  placeholder="Leave empty to turn alerts off"
                  value={settings.alert_email}
                  onChange={(e) => setSettings({ ...settings, alert_email: e.target.value })}
                  className="input-field flex-1 min-w-0 rounded-md px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleTestAlert}
                  disabled={sendingTest || !settings.alert_email || !alertEmailReady}
                  className="btn-ghost shrink-0 rounded-md px-3 py-1.5 text-xs cursor-pointer disabled:opacity-50"
                >
                  {sendingTest ? "Sending..." : "Send Test"}
                </button>
              </div>
              <p
                className="text-[11px] mt-1"
                style={{ color: alertEmailReady ? "var(--text-muted)" : "var(--warn-text)" }}
              >
                {alertEmailReady
                  ? "Emails you when a site goes down or comes back, and before SSL certificates and renewals expire."
                  : "Set RESEND_API_KEY on the server to send emails (free, see README)."}
              </p>
              {settings.alert_email !== savedAlertEmail && (
                <p className="text-[11px] mt-1 font-medium" style={{ color: "var(--warn-text)" }}>
                  Not saved yet. Click Save Settings to {settings.alert_email ? "get" : "turn off"}{" "}
                  alerts.
                </p>
              )}
              {lastAlert && (
                <p
                  className="text-[11px] mt-1 break-words"
                  style={{ color: lastAlert.error ? "var(--down-text)" : "var(--text-muted)" }}
                >
                  Last alert ({formatRelativeTime(lastAlert.at)}): “{lastAlert.subject}”{" "}
                  {lastAlert.error
                    ? `to ${lastAlert.to} failed. ${lastAlert.error}`
                    : `sent to ${lastAlert.to}`}
                </p>
              )}
            </div>

            <label className="block">
              <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Interface Theme
              </span>
              <select
                value={theme}
                onChange={(e) => {
                  setTheme(e.target.value === "light" ? "light" : "dark");
                }}
                className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
              >
                <option value="dark">Dark Ops (Default)</option>
                <option value="light">Clean Light</option>
              </select>
            </label>

            <button
              type="submit"
              disabled={savingSettings}
              className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {savingSettings ? "Saving..." : "Save Settings"}
            </button>
          </form>
        </section>

        {/* Right Column: Security + Backup */}
        <div className="space-y-4">
          <section className="surface-card rounded-lg overflow-hidden">
            <div
              className="flex items-center gap-2 px-4 py-2.5 border-b"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <Lock className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
              <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                Admin Password
              </h2>
            </div>
            <form onSubmit={handleChangePassword} className="p-4 space-y-3">
              <label className="block">
                <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  Current Password
                </span>
                <input
                  required
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  New Password (min 8 chars)
                </span>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  Confirm New Password
                </span>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
                />
              </label>
              <button
                type="submit"
                disabled={savingPassword}
                className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs cursor-pointer"
              >
                {savingPassword ? "Updating..." : "Update Password"}
              </button>
            </form>
          </section>

          <section className="surface-card rounded-lg overflow-hidden">
            <div
              className="flex items-center gap-2 px-4 py-2.5 border-b"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <Database className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
              <h2 className="text-xs font-semibold uppercase tracking-tight" style={{ color: "var(--text-secondary)" }}>
                SQLite Backup & Data
              </h2>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="flex flex-wrap gap-2">
                <a
                  href="/api/export?format=json"
                  className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> Export JSON Backup
                </a>
                <a
                  href="/api/export?format=csv"
                  className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> Export Renewals CSV
                </a>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" /> Import JSON
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImport}
                  className="hidden"
                />
              </div>
              <div
                className="pt-3 border-t flex flex-wrap items-center gap-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <button
                  type="button"
                  onClick={handleClearData}
                  className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs cursor-pointer"
                  style={{ color: "var(--down-text)" }}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Clear All Data
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
