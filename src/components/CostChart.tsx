"use client";

import React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from "recharts";
import { formatCurrency } from "@/lib/format";

interface CostDatum {
  label: string;
  monthly: number;
}

const COLORS = [
  "#38bdf8",
  "#10b981",
  "#a78bfa",
  "#f59e0b",
  "#fb7185",
  "#2dd4bf",
  "#94a3b8",
];

export function CostChart({
  data,
  currency = "USD",
  height = 190,
}: {
  data: CostDatum[];
  currency?: string;
  height?: number;
}) {
  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs rounded border border-dashed"
        style={{ height, color: "var(--text-muted)", borderColor: "var(--border-subtle)" }}
      >
        No recurring cost entries yet
      </div>
    );
  }

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
        >
          <CartesianGrid stroke="var(--chart-grid)" horizontal={false} strokeDasharray="3 3" />
          <XAxis
            type="number"
            tick={{ fill: "var(--text-muted)", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatCurrency(Number(v), currency)}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={88}
            tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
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
            formatter={(val) => [formatCurrency(Number(val ?? 0), currency) + " / mo", "Est."]}
          />
          <Bar dataKey="monthly" radius={[0, 4, 4, 0]} maxBarSize={18}>
            {data.map((_, idx) => (
              <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
