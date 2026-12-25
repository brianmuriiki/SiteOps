"use client";

import React from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from "recharts";
import type { HealthCheck } from "@/lib/types";
import { formatLatency } from "@/lib/format";

export function LatencyAreaChart({
  checks,
  height = 220,
}: {
  checks: HealthCheck[];
  height?: number;
}) {
  const data = [...checks]
    .reverse()
    .filter((c) => c.latency_ms !== null)
    .map((c) => ({
      time: new Date(c.checked_at).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      latency: Math.round(c.latency_ms ?? 0),
      status: c.status,
    }));

  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs rounded border border-dashed"
        style={{ height, color: "var(--text-muted)", borderColor: "var(--border-subtle)" }}
      >
        Run a health check to start recording latency history
      </div>
    );
  }

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="latencyFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="3 3" />
          <XAxis
            dataKey="time"
            tick={{ fill: "var(--text-muted)", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            minTickGap={32}
          />
          <YAxis
            tick={{ fill: "var(--text-muted)", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            width={48}
            tickFormatter={(v) => `${v}ms`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-strong)",
              borderRadius: 6,
              fontSize: 12,
              color: "var(--text-primary)",
            }}
            formatter={(val) => [formatLatency(Number(val ?? 0)), "Latency"]}
          />
          <Area
            type="monotone"
            dataKey="latency"
            stroke="#38bdf8"
            strokeWidth={2}
            fill="url(#latencyFill)"
            dot={false}
            activeDot={{ r: 3.5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LatencyComparisonChart({
  items,
  height = 220,
}: {
  items: Array<{ name: string; latency: number; status: string }>;
  height?: number;
}) {
  if (items.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs rounded border border-dashed"
        style={{ height, color: "var(--text-muted)", borderColor: "var(--border-subtle)" }}
      >
        No response-time measurements yet
      </div>
    );
  }

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={items} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="3 3" />
          <XAxis
            dataKey="name"
            tick={{ fill: "var(--text-secondary)", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            interval={0}
            angle={-18}
            textAnchor="end"
          />
          <YAxis
            tick={{ fill: "var(--text-muted)", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            width={48}
            tickFormatter={(v) => `${v}ms`}
          />
          <Tooltip
            cursor={{ fill: "var(--bg-hover)", opacity: 0.45 }}
            contentStyle={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-strong)",
              borderRadius: 6,
              fontSize: 12,
              color: "var(--text-primary)",
            }}
            formatter={(val) => [formatLatency(Number(val ?? 0)), "Response"]}
          />
          <Bar dataKey="latency" radius={[4, 4, 0, 0]} maxBarSize={36}>
            {items.map((item, idx) => (
              <Cell
                key={idx}
                fill={
                  item.status === "down"
                    ? "#ef4444"
                    : item.status === "degraded"
                    ? "#f59e0b"
                    : "#10b981"
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
