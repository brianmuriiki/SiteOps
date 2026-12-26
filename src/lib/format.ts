import type { BillingCycle, CurrencyTotal, RenewalStatus } from "./types";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "—";
  const diffSec = Math.round((Date.now() - ts) / 1000);
  if (diffSec < 10) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

// Parse YYYY-MM-DD as a local calendar date so it never shifts a day based on timezone.
export function parseDateOnly(value: string): Date | null {
  const match = DATE_ONLY_RE.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const dateOnly = parseDateOnly(iso);
  const date = dateOnly ?? new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatCurrency(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/** "$30 + ¥15,000", with the preferred currency first. */
export function formatCurrencyTotals(
  totals: CurrencyTotal[],
  preferred: string,
  multiplier = 1
): string {
  if (totals.length === 0) return formatCurrency(0, preferred);
  return [...totals]
    .sort((a, b) => Number(b.currency === preferred) - Number(a.currency === preferred))
    .map((t) => formatCurrency(t.monthly * multiplier, t.currency))
    .join(" + ");
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}

export function formatUrlHost(url: string | null | undefined): string {
  if (!url) return "—";
  try {
    const parsed = new URL(url);
    return parsed.host + (parsed.pathname !== "/" ? parsed.pathname : "");
  } catch {
    return url;
  }
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "project";
}

export function normalizeUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function isValidHttpUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function csvEscape(value: unknown): string {
  let str = String(value ?? "");
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function billingCycleLabel(cycle: BillingCycle): string {
  switch (cycle) {
    case "monthly":
      return "/mo";
    case "quarterly":
      return "/qtr";
    case "yearly":
      return "/yr";
    case "one-time":
      return "once";
  }
}

export function renewalMonthlyEstimate(
  cost: number,
  cycle: BillingCycle,
  status: RenewalStatus
): number {
  if (status !== "active") return 0;
  if (cycle === "monthly") return cost;
  if (cycle === "quarterly") return cost / 3;
  if (cycle === "yearly") return cost / 12;
  return 0;
}

export const PROJECT_TYPES = [
  { value: "website", label: "Website" },
  { value: "web-app", label: "Web App" },
  { value: "api", label: "API" },
  { value: "mobile-app", label: "Mobile App" },
  { value: "tool", label: "Internal Tool" },
] as const;

export const ENVIRONMENTS = [
  { value: "production", label: "Production" },
  { value: "staging", label: "Staging" },
  { value: "development", label: "Development" },
] as const;

export const RENEWAL_CATEGORIES = [
  { value: "domain", label: "Domain" },
  { value: "hosting", label: "Hosting" },
  { value: "database", label: "Database" },
  { value: "email", label: "Email" },
  { value: "ssl", label: "SSL Cert" },
  { value: "saas", label: "SaaS" },
  { value: "storage", label: "Storage" },
  { value: "other", label: "Other" },
] as const;

export const BILLING_CYCLES = [
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
  { value: "one-time", label: "One-time" },
] as const;

export const LINK_CATEGORIES = [
  { value: "app", label: "App" },
  { value: "admin", label: "Admin" },
  { value: "repo", label: "Repo" },
  { value: "docs", label: "Docs" },
  { value: "monitoring", label: "Monitoring" },
  { value: "billing", label: "Billing" },
  { value: "other", label: "Other" },
] as const;
