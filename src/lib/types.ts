import { parseDateOnly } from "./format";

export type ProjectType = "website" | "web-app" | "api" | "mobile-app" | "tool";
export type Environment = "production" | "staging" | "development";
export type ManualStatus = "active" | "maintenance" | "archived";
export type HealthStatus = "up" | "degraded" | "down" | "unknown";
export type LinkCategory =
  | "app"
  | "admin"
  | "repo"
  | "docs"
  | "monitoring"
  | "billing"
  | "other";
export type RenewalCategory =
  | "domain"
  | "hosting"
  | "database"
  | "email"
  | "ssl"
  | "saas"
  | "storage"
  | "other";
export type BillingCycle = "monthly" | "quarterly" | "yearly" | "one-time";
export type RenewalStatus = "active" | "paused" | "cancelled";

export interface ProjectLink {
  id: number;
  project_id: number;
  label: string;
  url: string;
  category: LinkCategory;
  sort_order: number;
}

export interface CurrencyTotal {
  currency: string;
  monthly: number;
}

export interface Project {
  id: number;
  name: string;
  slug: string;
  type: ProjectType;
  environment: Environment;
  status_manual: ManualStatus;
  primary_url: string | null;
  health_url: string | null;
  repo_url: string | null;
  docs_url: string | null;
  admin_url: string | null;
  tags: string[];
  provider: string | null;
  tech_stack: string | null;
  description: string | null;
  notes: string | null;
  is_pinned: boolean;
  check_enabled: boolean;
  expected_status: number | null;
  last_status: HealthStatus;
  last_http_status: number | null;
  last_latency_ms: number | null;
  last_checked_at: string | null;
  last_error: string | null;
  ssl_issuer: string | null;
  ssl_valid_to: string | null;
  ssl_days_left: number | null;
  ssl_checked_at: string | null;
  uptime_24h: number | null;
  created_at: string;
  updated_at: string;
  links?: ProjectLink[];
  recent_checks?: HealthCheckPoint[];
  monthly_costs?: CurrencyTotal[];
}

export interface HealthCheck {
  id: number;
  project_id: number;
  checked_at: string;
  status: Exclude<HealthStatus, "unknown">;
  http_status: number | null;
  latency_ms: number | null;
  ssl_days_left: number | null;
  ssl_valid_to: string | null;
  error_message: string | null;
  project_name?: string;
  primary_url?: string | null;
}

export interface HealthCheckPoint {
  checked_at: string;
  status: Exclude<HealthStatus, "unknown">;
  latency_ms: number | null;
  http_status: number | null;
}

export interface Renewal {
  id: number;
  project_id: number | null;
  project_name?: string | null;
  title: string;
  category: RenewalCategory;
  provider: string | null;
  account_label: string | null;
  cost_amount: number;
  currency: string;
  billing_cycle: BillingCycle;
  next_renewal_date: string;
  auto_renew: boolean;
  status: RenewalStatus;
  portal_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppSettings {
  check_interval_minutes: number;
  default_timeout_ms: number;
  auto_check_enabled: boolean;
  currency: string;
  ssl_warn_days: number;
  renewal_warn_days: number;
  theme_default: "dark" | "light";
  degraded_latency_ms: number;
  /** Where alerts are emailed; empty turns them off */
  alert_email: string;
}

/** What happened to the alerts of one run of health checks */
export interface AlertOutcome {
  sent: number;
  to?: string;
  error?: string;
  /** Why a project that is down sent nothing */
  note?: string;
}

/** The most recent attempt to email alerts, shown in Settings */
export interface LastAlert {
  at: string;
  subject: string;
  to: string;
  error?: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  check_interval_minutes: 5,
  default_timeout_ms: 8000,
  auto_check_enabled: false,
  currency: "USD",
  ssl_warn_days: 30,
  renewal_warn_days: 30,
  theme_default: "dark",
  degraded_latency_ms: 1500,
  alert_email: "",
};

export type AiProvider = "openai" | "anthropic" | "gemini" | "custom";

export interface AiConfigPublic {
  provider: AiProvider;
  model: string;
  base_url: string | null;
  has_api_key: boolean;
  api_key_masked: string | null;
  system_prompt: string | null;
  temperature: number;
  max_tokens: number;
  include_fleet_context: boolean;
  updated_at: string | null;
}

export interface AiConversation {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
  message_count?: number;
}

export interface AiMessage {
  id: number;
  conversation_id: number;
  role: "user" | "assistant";
  content: string;
  model: string | null;
  created_at: string;
}

// Reasoning models count their thinking toward this limit, so leave generous headroom.
export const DEFAULT_AI_MAX_TOKENS = 8192;
export const MAX_AI_MAX_TOKENS = 32768;

export const AI_PROVIDER_PRESETS: Record<
  AiProvider,
  { label: string; defaultModel: string; defaultBaseUrl: string; models: string[]; keyPlaceholder: string }
> = {
  openai: {
    label: "OpenAI",
    defaultModel: "gpt-6-luna",
    defaultBaseUrl: "https://api.openai.com/v1",
    models: ["gpt-6-luna", "gpt-6.2-sol", "gpt-6.3-astra"],
    keyPlaceholder: "sk-...",
  },
  anthropic: {
    label: "Anthropic (Claude)",
    defaultModel: "claude-sonnet-5-6",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    models: ["claude-sonnet-5-6", "claude-haiku-5-5", "claude-opus-5-6"],
    keyPlaceholder: "sk-ant-...",
  },
  gemini: {
    label: "Google Gemini",
    defaultModel: "gemini-3.5-flash-lite",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    models: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-neon"],
    keyPlaceholder: "AIza...",
  },
  custom: {
    label: "OpenAI-Compatible (Custom)",
    defaultModel: "llama-3.3-70b-versatile",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    models: [],
    keyPlaceholder: "API key (optional for local Ollama)",
  },
};

/** True when both configs send requests, and therefore the API key, to the same place. */
export function isSameAiTarget(
  a: { provider: AiProvider; base_url: string | null },
  b: { provider: AiProvider; base_url: string | null }
): boolean {
  const baseUrl = (cfg: { provider: AiProvider; base_url: string | null }) =>
    (cfg.base_url || AI_PROVIDER_PRESETS[cfg.provider].defaultBaseUrl).replace(/\/+$/, "");
  return a.provider === b.provider && baseUrl(a) === baseUrl(b);
}

export function monthlyCostForRenewal(
  cost: number,
  cycle: BillingCycle,
  status: RenewalStatus
): number {
  if (status !== "active") return 0;
  switch (cycle) {
    case "monthly":
      return cost;
    case "quarterly":
      return cost / 3;
    case "yearly":
      return cost / 12;
    case "one-time":
      return 0;
  }
}

/** Monthly totals per currency: amounts in different currencies can't be added together. */
export function monthlyCostsByCurrency(
  renewals: Array<Pick<Renewal, "cost_amount" | "billing_cycle" | "status" | "currency">>
): CurrencyTotal[] {
  const totals = new Map<string, number>();
  for (const r of renewals) {
    const monthly = monthlyCostForRenewal(r.cost_amount, r.billing_cycle, r.status);
    if (monthly > 0) totals.set(r.currency, (totals.get(r.currency) ?? 0) + monthly);
  }
  return Array.from(totals, ([currency, monthly]) => ({
    currency,
    monthly: Number(monthly.toFixed(2)),
  })).sort((a, b) => a.currency.localeCompare(b.currency));
}

/** Charts can only show one currency: the preferred one, unless nothing is billed in it. */
export function pickChartCurrency(totals: CurrencyTotal[], preferred: string): string {
  if (totals.length === 0 || totals.some((t) => t.currency === preferred)) return preferred;
  return totals[0].currency;
}

export function daysUntilDate(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const target = parseDateOnly(isoDate) ?? new Date(isoDate);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const startToday = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const startTarget = Date.UTC(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  );
  return Math.round((startTarget - startToday) / 86_400_000);
}
