"use client";

import React, { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("SiteOps error boundary:", error);
  }, [error]);

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <div className="w-full max-w-md surface-card rounded-xl p-6 text-center space-y-3">
        <div
          className="h-10 w-10 rounded-lg mx-auto flex items-center justify-center"
          style={{ backgroundColor: "var(--down-soft)", color: "var(--down)" }}
        >
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h1 className="text-sm font-semibold">Something went wrong</h1>
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
          A server or rendering error occurred. If you recently rebuilt the app,
          restart your Next.js server and refresh the page.
        </p>
        {error.digest && (
          <p className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
            digest: {error.digest}
          </p>
        )}
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Try Again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-ghost rounded-md px-3 py-1.5 text-xs cursor-pointer"
          >
            Hard Reload
          </button>
        </div>
      </div>
    </div>
  );
}
