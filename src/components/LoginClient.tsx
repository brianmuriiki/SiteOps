"use client";

import React, { useState } from "react";
import { Lock, ArrowRight } from "lucide-react";
import { SiteOpsLogo } from "./SiteOpsLogo";

export function LoginClient({
  ephemeralWarning = false,
  sessionExpired = false,
}: {
  ephemeralWarning?: boolean;
  sessionExpired?: boolean;
}) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Invalid credentials");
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
      <div className="w-full max-w-sm surface-card rounded-xl p-6 shadow-2xl">
        <div className="flex items-center gap-3 mb-5">
          <SiteOpsLogo size={34} className="shrink-0" />
          <div>
            <h1 className="text-base font-semibold leading-tight">SiteOps</h1>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Sign in to manage your websites & apps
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
          {sessionExpired && !error && (
            <div
              className="rounded-md px-3 py-2 text-xs"
              style={{
                backgroundColor: "var(--warn-soft)",
                color: "var(--warn-text)",
                border: "1px solid var(--warn)",
              }}
            >
              Your session has expired. Please sign in again.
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
              Username
            </span>
            <input
              required
              autoComplete="username"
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
              Password
            </span>
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field w-full rounded-md px-3 py-2 text-xs"
              placeholder="Enter admin password"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs cursor-pointer mt-1"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{loading ? "Signing in..." : "Sign In"}</span>
            {!loading && <ArrowRight className="h-3.5 w-3.5" />}
          </button>
        </form>
      </div>
    </div>
  );
}
