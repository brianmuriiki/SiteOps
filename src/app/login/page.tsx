"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, ArrowRight } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/auth/status")
      .then((r) => r.json())
      .then((d: { initialized?: boolean; authenticated?: boolean }) => {
        if (d.initialized === false) {
          router.replace("/setup");
        } else if (d.authenticated) {
          router.replace("/");
        }
      })
      .catch(() => {});
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Invalid credentials");
        setLoading(false);
        return;
      }
      router.push("/");
      router.refresh();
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
        <div className="flex items-center gap-2.5 mb-5">
          <div
            className="h-8 w-8 rounded-lg flex items-center justify-center font-mono text-xs font-bold"
            style={{ backgroundColor: "var(--accent)", color: "#08101a" }}
          >
            SO
          </div>
          <div>
            <h1 className="text-base font-semibold leading-tight">SiteOps</h1>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Sign in to manage your websites & apps
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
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
