"use client";

import React, { useState } from "react";
import { ShieldCheck, ArrowRight } from "lucide-react";

export function SetupClient({
  ephemeralWarning = false,
}: {
  ephemeralWarning?: boolean;
}) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loadDemo, setLoadDemo] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/setup", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, loadDemo }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Setup failed");
        setLoading(false);
        return;
      }
      window.location.assign("/");
    } catch {
      setError("Connection failed");
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <div className="w-full max-w-md surface-card rounded-xl p-6 shadow-2xl">
        <div className="flex items-center gap-3 mb-5">
          <div
            className="h-9 w-9 rounded-lg flex items-center justify-center"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold leading-tight">
              Initialize SiteOps
            </h1>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Create your single-admin login to protect your dashboard
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {ephemeralWarning && (
            <div
              className="rounded-md px-3 py-2 text-[11px] leading-snug"
              style={{
                backgroundColor: "var(--warn-soft)",
                color: "var(--warn-text)",
                border: "1px solid var(--warn)",
              }}
            >
              No shared database configured (<code className="font-mono">TURSO_DATABASE_URL</code>). On serverless hosts like Vercel, sessions and sites will not persist across instances until you add Turso credentials.
            </div>
          )}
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

          <label className="block">
            <span
              className="block text-[11px] font-medium mb-1"
              style={{ color: "var(--text-secondary)" }}
            >
              Admin Username
            </span>
            <input
              required
              minLength={2}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="input-field w-full rounded-md px-3 py-2 text-xs"
            />
          </label>

          <label className="block">
            <span
              className="block text-[11px] font-medium mb-1"
              style={{ color: "var(--text-secondary)" }}
            >
              Password (min. 8 characters)
            </span>
            <input
              required
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field w-full rounded-md px-3 py-2 text-xs"
              placeholder="Choose a strong password"
            />
          </label>

          <label className="block">
            <span
              className="block text-[11px] font-medium mb-1"
              style={{ color: "var(--text-secondary)" }}
            >
              Confirm Password
            </span>
            <input
              required
              type="password"
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="input-field w-full rounded-md px-3 py-2 text-xs"
              placeholder="Re-enter password"
            />
          </label>

          <label
            className="flex items-start gap-2.5 rounded-lg p-3 cursor-pointer select-none"
            style={{
              backgroundColor: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <input
              type="checkbox"
              checked={loadDemo}
              onChange={(e) => setLoadDemo(e.target.checked)}
              className="mt-0.5"
            />
            <div className="text-[11px] leading-snug">
              <div className="font-medium">Pre-load sample sites & renewals</div>
              <div style={{ color: "var(--text-muted)" }}>
                Populates 6 example websites/apps and 8 renewals so you can explore the layout immediately. You can clear them anytime in Settings.
              </div>
            </div>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs cursor-pointer"
          >
            <span>{loading ? "Setting up..." : "Create Admin & Launch"}</span>
            {!loading && <ArrowRight className="h-3.5 w-3.5" />}
          </button>
        </form>
      </div>
    </div>
  );
}
