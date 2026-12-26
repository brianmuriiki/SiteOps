import { z } from "zod";
import { normalizeUrl } from "./format";
import { DEFAULT_AI_MAX_TOKENS, MAX_AI_MAX_TOKENS } from "./types";

const optionalUrl = z
  .string()
  .optional()
  .nullable()
  .transform((val) => {
    if (!val || !val.trim()) return null;
    return normalizeUrl(val);
  })
  .refine(
    (val) => {
      if (val === null) return true;
      try {
        const u = new URL(val);
        return u.protocol === "http:" || u.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Must be a valid http:// or https:// URL" }
  );

export const projectLinkSchema = z.object({
  label: z.string().trim().min(1, "Label is required").max(60),
  url: z
    .string()
    .trim()
    .min(1, "URL is required")
    .transform((v) => normalizeUrl(v) ?? "")
    .refine((v) => {
      try {
        const u = new URL(v);
        return u.protocol === "http:" || u.protocol === "https:";
      } catch {
        return false;
      }
    }, "Must be a valid http:// or https:// URL"),
  category: z
    .enum(["app", "admin", "repo", "docs", "monitoring", "billing", "other"])
    .default("other"),
  sort_order: z.number().int().min(0).default(0),
});

// Base field schemas carry no defaults: Zod applies a default even when the field is
// optional, so a partial update would overwrite stored values the client never sent.
const projectFieldsSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(100),
  type: z
    .enum(["website", "web-app", "api", "mobile-app", "tool"]),
  environment: z
    .enum(["production", "staging", "development"]),
  status_manual: z
    .enum(["active", "maintenance", "archived"]),
  primary_url: optionalUrl,
  health_url: optionalUrl,
  repo_url: optionalUrl,
  docs_url: optionalUrl,
  admin_url: optionalUrl,
  tags: z
    .array(z.string().trim().min(1).max(32))
    .max(15),
  provider: z.string().trim().max(80).optional().nullable(),
  tech_stack: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(5000).optional().nullable(),
  is_pinned: z.boolean(),
  check_enabled: z.boolean(),
  expected_status: z.number().int().min(100).max(599).optional().nullable(),
  links: z.array(projectLinkSchema).max(30).optional(),
});

export const projectCreateSchema = projectFieldsSchema.extend({
  type: projectFieldsSchema.shape.type.default("website"),
  environment: projectFieldsSchema.shape.environment.default("production"),
  status_manual: projectFieldsSchema.shape.status_manual.default("active"),
  tags: projectFieldsSchema.shape.tags.default([]),
  is_pinned: projectFieldsSchema.shape.is_pinned.default(false),
  check_enabled: projectFieldsSchema.shape.check_enabled.default(true),
});

export const projectUpdateSchema = projectFieldsSchema.partial();

const renewalFieldsSchema = z.object({
  project_id: z.number().int().positive().optional().nullable(),
  title: z.string().trim().min(1, "Title is required").max(120),
  category: z
    .enum(["domain", "hosting", "database", "email", "ssl", "saas", "storage", "other"]),
  provider: z.string().trim().max(80).optional().nullable(),
  account_label: z.string().trim().max(100).optional().nullable(),
  cost_amount: z.number().finite().min(0).max(1_000_000),
  currency: z.string().trim().min(3).max(3).transform((v) => v.toUpperCase()),
  billing_cycle: z
    .enum(["monthly", "quarterly", "yearly", "one-time"]),
  next_renewal_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format"),
  auto_renew: z.boolean(),
  status: z.enum(["active", "paused", "cancelled"]),
  portal_url: optionalUrl,
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const renewalCreateSchema = renewalFieldsSchema.extend({
  category: renewalFieldsSchema.shape.category.default("hosting"),
  currency: renewalFieldsSchema.shape.currency.default("USD"),
  billing_cycle: renewalFieldsSchema.shape.billing_cycle.default("yearly"),
  auto_renew: renewalFieldsSchema.shape.auto_renew.default(true),
  status: renewalFieldsSchema.shape.status.default("active"),
});

export const renewalUpdateSchema = renewalFieldsSchema.partial();

export const settingsUpdateSchema = z.object({
  check_interval_minutes: z.number().int().min(1).max(1440).optional(),
  default_timeout_ms: z.number().int().min(1000).max(30000).optional(),
  auto_check_enabled: z.boolean().optional(),
  currency: z.string().trim().min(3).max(3).transform((v) => v.toUpperCase()).optional(),
  ssl_warn_days: z.number().int().min(3).max(180).optional(),
  renewal_warn_days: z.number().int().min(3).max(180).optional(),
  theme_default: z.enum(["dark", "light"]).optional(),
  degraded_latency_ms: z.number().int().min(200).max(15000).optional(),
});

export const setupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, "Username must be at least 2 characters")
    .max(40),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(200),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(200),
});

export const aiConfigUpdateSchema = z.object({
  provider: z.enum(["openai", "anthropic", "gemini", "custom"]),
  model: z.string().trim().min(1, "Model name is required").max(120),
  base_url: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim().replace(/\/+$/, "") : null))
    .refine(
      (val) => {
        if (!val) return true;
        try {
          const u = new URL(val);
          return u.protocol === "http:" || u.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "Base URL must start with http:// or https://" }
    ),
  api_key: z.string().max(400).optional(),
  clear_api_key: z.boolean().optional().default(false),
  system_prompt: z.string().max(4000).optional().nullable(),
  temperature: z.number().finite().min(0).max(2).default(0.4),
  max_tokens: z.number().int().min(64).max(MAX_AI_MAX_TOKENS).default(DEFAULT_AI_MAX_TOKENS),
  include_fleet_context: z.boolean().default(true),
});

export const aiChatSchema = z.object({
  conversation_id: z.number().int().positive().optional().nullable(),
  message: z.string().trim().min(1, "Message cannot be empty").max(12000),
  include_fleet_context: z.boolean().optional(),
});

export const aiTestSchema = z.object({
  provider: z.enum(["openai", "anthropic", "gemini", "custom"]).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  base_url: z
    .string()
    .optional()
    .nullable()
    .transform((v) => {
      if (v === undefined) return undefined;
      if (v === null || !v.trim()) return null;
      return v.trim().replace(/\/+$/, "");
    })
    .refine(
      (val) => {
        if (val === undefined || val === null) return true;
        try {
          const u = new URL(val);
          return u.protocol === "http:" || u.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "Base URL must start with http:// or https://" }
    ),
  api_key: z.string().max(400).optional(),
});
