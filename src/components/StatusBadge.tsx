"use client";

import React from "react";
import type { Environment, HealthStatus, ProjectType } from "@/lib/types";

export function StatusPill({
  status,
  compact = false,
}: {
  status: HealthStatus;
  compact?: boolean;
}) {
  const config = {
    up: { label: "UP", bg: "var(--up-soft)", fg: "var(--up-text)", dot: "var(--up)" },
    degraded: {
      label: "SLOW",
      bg: "var(--warn-soft)",
      fg: "var(--warn-text)",
      dot: "var(--warn)",
    },
    down: {
      label: "DOWN",
      bg: "var(--down-soft)",
      fg: "var(--down-text)",
      dot: "var(--down)",
    },
    unknown: {
      label: "IDLE",
      bg: "var(--unknown-soft)",
      fg: "var(--text-secondary)",
      dot: "var(--unknown)",
    },
  }[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded px-1.5 font-mono font-semibold uppercase tracking-wide tabular-nums ${
        compact ? "py-0.5 text-[10px]" : "py-0.5 text-[10px]"
      }`}
      style={{ backgroundColor: config.bg, color: config.fg }}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${status === "up" ? "animate-pulse" : ""}`}
        style={{ backgroundColor: config.dot }}
      />
      {config.label}
    </span>
  );
}

export function StatusDot({ status }: { status: HealthStatus }) {
  const color =
    status === "up"
      ? "var(--up)"
      : status === "degraded"
      ? "var(--warn)"
      : status === "down"
      ? "var(--down)"
      : "var(--unknown)";
  return (
    <span
      className="inline-block h-2 w-2 rounded-full shrink-0"
      style={{ backgroundColor: color }}
      title={status.toUpperCase()}
    />
  );
}

export function EnvBadge({ env }: { env: Environment }) {
  const label = env === "production" ? "prod" : env === "staging" ? "stg" : "dev";
  const style =
    env === "production"
      ? { backgroundColor: "var(--accent-soft)", color: "var(--accent-text)" }
      : env === "staging"
      ? { backgroundColor: "var(--warn-soft)", color: "var(--warn-text)" }
      : { backgroundColor: "var(--unknown-soft)", color: "var(--text-secondary)" };
  return (
    <span
      className="inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider"
      style={style}
    >
      {label}
    </span>
  );
}

export function TypeBadge({ type }: { type: ProjectType }) {
  const labels: Record<ProjectType, string> = {
    website: "WEB",
    "web-app": "APP",
    api: "API",
    "mobile-app": "MOB",
    tool: "TOOL",
  };
  return (
    <span
      className="inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider"
      style={{
        backgroundColor: "var(--bg-elevated)",
        border: "1px solid var(--border-subtle)",
        color: "var(--text-secondary)",
      }}
    >
      {labels[type]}
    </span>
  );
}

export function SslBadge({
  daysLeft,
  warnDays = 30,
}: {
  daysLeft: number | null;
  warnDays?: number;
}) {
  if (daysLeft === null || daysLeft === undefined) {
    return (
      <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
        —
      </span>
    );
  }
  const style =
    daysLeft < 0
      ? { backgroundColor: "var(--down-soft)", color: "var(--down-text)" }
      : daysLeft <= warnDays
      ? { backgroundColor: "var(--warn-soft)", color: "var(--warn-text)" }
      : { backgroundColor: "var(--up-soft)", color: "var(--up-text)" };
  return (
    <span
      className="inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
      style={style}
    >
      {daysLeft < 0 ? `EXP ${Math.abs(daysLeft)}d` : `${daysLeft}d`}
    </span>
  );
}

export function RenewalUrgencyBadge({
  days,
  warnDays = 30,
}: {
  days: number | null;
  warnDays?: number;
}) {
  if (days === null) {
    return <span style={{ color: "var(--text-muted)" }}>—</span>;
  }
  const style =
    days < 0
      ? { backgroundColor: "var(--down-soft)", color: "var(--down-text)" }
      : days <= 7
      ? { backgroundColor: "var(--down-soft)", color: "var(--down-text)" }
      : days <= warnDays
      ? { backgroundColor: "var(--warn-soft)", color: "var(--warn-text)" }
      : { backgroundColor: "var(--unknown-soft)", color: "var(--text-secondary)" };
  const label =
    days < 0 ? `${Math.abs(days)}d overdue` : days === 0 ? "Today" : `${days}d`;
  return (
    <span
      className="inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums whitespace-nowrap"
      style={style}
    >
      {label}
    </span>
  );
}
