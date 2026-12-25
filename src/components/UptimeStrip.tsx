"use client";

import React from "react";
import type { HealthCheckPoint } from "@/lib/types";
import { formatLatency, formatRelativeTime } from "@/lib/format";

export function UptimeStrip({
  checks = [],
  slots = 24,
}: {
  checks?: HealthCheckPoint[];
  slots?: number;
}) {
  const padded: Array<HealthCheckPoint | null> = [];
  const slice = checks.slice(-slots);
  const missing = Math.max(0, slots - slice.length);
  for (let i = 0; i < missing; i++) padded.push(null);
  for (const pt of slice) padded.push(pt);

  return (
    <div className="flex items-center gap-[2px]" aria-label="Recent check history">
      {padded.map((pt, idx) => {
        const bg = !pt
          ? "var(--border-subtle)"
          : pt.status === "up"
          ? "var(--up)"
          : pt.status === "degraded"
          ? "var(--warn)"
          : "var(--down)";
        const title = pt
          ? `${pt.status.toUpperCase()} · ${pt.http_status ?? "ERR"} · ${formatLatency(
              pt.latency_ms
            )} · ${formatRelativeTime(pt.checked_at)}`
          : "No check data";
        return (
          <span
            key={idx}
            title={title}
            className="h-4 w-[3px] rounded-[1px] transition-opacity hover:opacity-75"
            style={{ backgroundColor: bg, opacity: pt ? 0.92 : 0.45 }}
          />
        );
      })}
    </div>
  );
}
