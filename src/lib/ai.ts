import { decryptSecret, encryptSecret, maskApiKey } from "./crypto";
import { dbAll, dbGet, dbRun, getSettings, listProjectsWithMeta, listRenewals, mapCheckRow } from "./db";
import {
  AI_PROVIDER_PRESETS,
  DEFAULT_AI_MAX_TOKENS,
  daysUntilDate,
  isSameAiTarget,
  monthlyCostsByCurrency,
  type AiConfigPublic,
  type AiConversation,
  type AiMessage,
  type AiProvider,
  type CurrencyTotal,
} from "./types";

export interface StoredAiConfig {
  provider: AiProvider;
  model: string;
  base_url: string | null;
  api_key: string | null;
  system_prompt: string | null;
  temperature: number;
  max_tokens: number;
  include_fleet_context: boolean;
  updated_at: string | null;
}

const DEFAULT_SYSTEM_PROMPT = `You are SiteOps AI, a concise, practical DevOps and portfolio operations assistant embedded inside the user's self-hosted website & app management dashboard.
Help the user analyze uptime, SSL expirations, slow endpoints, hosting/domain renewals, cost optimizations, incident troubleshooting, and deployment checklists.
Keep responses crisp, structured, and actionable. Reference exact project names, URLs, HTTP codes, SSL days, and renewal dates from the live fleet snapshot when relevant.`;

function parseAiProvider(raw: unknown): AiProvider {
  const providerRaw = String(raw || "openai");
  return providerRaw === "anthropic" ||
    providerRaw === "gemini" ||
    providerRaw === "custom"
    ? providerRaw
    : "openai";
}

export async function getStoredAiConfig(): Promise<StoredAiConfig> {
  const row = await dbGet("SELECT * FROM ai_config WHERE id = 1");

  if (!row) {
    return {
      provider: "openai",
      model: AI_PROVIDER_PRESETS.openai.defaultModel,
      base_url: null,
      api_key: null,
      system_prompt: null,
      temperature: 0.4,
      max_tokens: DEFAULT_AI_MAX_TOKENS,
      include_fleet_context: true,
      updated_at: null,
    };
  }

  const provider = parseAiProvider(row.provider);

  const encrypted = row.api_key_encrypted ? String(row.api_key_encrypted) : null;
  const apiKey = encrypted ? decryptSecret(encrypted) : null;

  return {
    provider,
    model: String(row.model || AI_PROVIDER_PRESETS[provider].defaultModel),
    base_url: row.base_url ? String(row.base_url) : null,
    api_key: apiKey,
    system_prompt: row.system_prompt ? String(row.system_prompt) : null,
    temperature: Number(row.temperature ?? 0.4),
    max_tokens: Number(row.max_tokens ?? DEFAULT_AI_MAX_TOKENS),
    include_fleet_context: Boolean(row.include_fleet_context ?? 1),
    updated_at: row.updated_at ? String(row.updated_at) : null,
  };
}

export async function getPublicAiConfig(): Promise<AiConfigPublic> {
  const cfg = await getStoredAiConfig();
  return {
    provider: cfg.provider,
    model: cfg.model,
    base_url: cfg.base_url,
    has_api_key: Boolean(cfg.api_key),
    api_key_masked: maskApiKey(cfg.api_key),
    system_prompt: cfg.system_prompt,
    temperature: cfg.temperature,
    max_tokens: cfg.max_tokens,
    include_fleet_context: cfg.include_fleet_context,
    updated_at: cfg.updated_at,
  };
}

export async function saveAiConfig(input: {
  provider: AiProvider;
  model: string;
  base_url: string | null;
  api_key?: string;
  clear_api_key?: boolean;
  system_prompt?: string | null;
  temperature: number;
  max_tokens: number;
  include_fleet_context: boolean;
}): Promise<AiConfigPublic> {
  const existingRow = await dbGet(
    "SELECT provider, base_url, api_key_encrypted FROM ai_config WHERE id = 1"
  );

  const targetChanged = !isSameAiTarget(input, {
    provider: parseAiProvider(existingRow?.provider),
    base_url: existingRow?.base_url ? String(existingRow.base_url) : null,
  });

  let nextEncrypted: string | null = existingRow?.api_key_encrypted
    ? String(existingRow.api_key_encrypted)
    : null;
  if (input.clear_api_key) {
    nextEncrypted = null;
  } else if (input.api_key && input.api_key.trim().length > 0) {
    nextEncrypted = encryptSecret(input.api_key.trim());
  } else if (targetChanged) {
    // Never carry an existing key over to a different provider or endpoint.
    nextEncrypted = null;
  }

  const now = new Date().toISOString();
  await dbRun(
    `INSERT INTO ai_config
      (id, provider, model, base_url, api_key_encrypted, system_prompt, temperature, max_tokens, include_fleet_context, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       provider = excluded.provider,
       model = excluded.model,
       base_url = excluded.base_url,
       api_key_encrypted = excluded.api_key_encrypted,
       system_prompt = excluded.system_prompt,
       temperature = excluded.temperature,
       max_tokens = excluded.max_tokens,
       include_fleet_context = excluded.include_fleet_context,
       updated_at = excluded.updated_at`,
    [
      input.provider,
      input.model.trim(),
      input.base_url,
      nextEncrypted,
      input.system_prompt?.trim() || null,
      input.temperature,
      input.max_tokens,
      input.include_fleet_context ? 1 : 0,
      now,
    ]
  );

  return getPublicAiConfig();
}

export async function listAiConversations(): Promise<AiConversation[]> {
  const rows = await dbAll(
    `SELECT c.id, c.title, c.created_at, c.updated_at,
            COUNT(m.id) as message_count
     FROM ai_conversations c
     LEFT JOIN ai_messages m ON m.conversation_id = c.id
     GROUP BY c.id
     ORDER BY c.updated_at DESC, c.id DESC
     LIMIT 50`
  );

  return rows.map((r) => ({
    id: Number(r.id),
    title: String(r.title),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
    message_count: Number(r.message_count ?? 0),
  }));
}

export async function getAiConversationMessages(
  conversationId: number
): Promise<AiMessage[]> {
  const rows = await dbAll(
    `SELECT id, conversation_id, role, content, model, created_at
     FROM ai_messages
     WHERE conversation_id = ?
     ORDER BY id ASC`,
    [conversationId]
  );

  return rows.map((r) => ({
    id: Number(r.id),
    conversation_id: Number(r.conversation_id),
    role: r.role === "assistant" ? "assistant" : "user",
    content: String(r.content),
    model: r.model ? String(r.model) : null,
    created_at: String(r.created_at),
  }));
}

export async function buildFleetContextSnapshot(): Promise<string> {
  const [settings, projects, renewals, incidentRows] = await Promise.all([
    getSettings(),
    listProjectsWithMeta(),
    listRenewals(),
    dbAll(
      `SELECT h.*, p.name as project_name
       FROM health_checks h
       JOIN projects p ON p.id = h.project_id
       WHERE h.status IN ('down', 'degraded')
       ORDER BY h.checked_at DESC
       LIMIT 12`
    ),
  ]);

  const activeProjects = projects.filter((p) => p.status_manual !== "archived");
  const up = activeProjects.filter((p) => p.last_status === "up").length;
  const degraded = activeProjects.filter((p) => p.last_status === "degraded").length;
  const down = activeProjects.filter((p) => p.last_status === "down").length;
  const sslSoon = activeProjects.filter(
    (p) => p.ssl_days_left !== null && p.ssl_days_left <= settings.ssl_warn_days
  ).length;

  const activeRenewals = renewals.filter((r) => r.status === "active");
  const costText = (totals: CurrencyTotal[], multiplier = 1) =>
    totals.map((t) => `${t.currency} ${(t.monthly * multiplier).toFixed(2)}`).join(" + ") || "0";
  const monthlyCosts = monthlyCostsByCurrency(activeRenewals);

  const incidents = incidentRows.map(mapCheckRow);

  const lines: string[] = [
    `LIVE SITEOPS FLEET SNAPSHOT (as of ${new Date().toISOString()}):`,
    `KPIs: ${projects.length} total projects (${activeProjects.length} active), ${up} UP, ${degraded} SLOW, ${down} DOWN, ${sslSoon} SSL expiring <= ${settings.ssl_warn_days}d. Est recurring cost: ${costText(monthlyCosts)}/mo (${costText(monthlyCosts, 12)}/yr).`,
    "",
    "PROJECTS:",
  ];

  if (projects.length === 0) {
    lines.push("- None added yet.");
  } else {
    for (const p of projects.slice(0, 60)) {
      lines.push(
        `- ${p.name} [${p.type}/${p.environment}] status=${p.last_status.toUpperCase()} http=${p.last_http_status ?? "—"} latency=${p.last_latency_ms ?? "—"}ms uptime24h=${p.uptime_24h ?? "—"}% sslDays=${p.ssl_days_left ?? "—"} provider=${p.provider ?? "—"} url=${p.primary_url ?? "—"} costMo=${costText(p.monthly_costs ?? [])}${p.last_error ? ` error="${p.last_error}"` : ""}`
      );
    }
  }

  lines.push("", "UPCOMING RENEWALS (active):");
  if (activeRenewals.length === 0) {
    lines.push("- None added yet.");
  } else {
    for (const r of activeRenewals.slice(0, 40)) {
      const days = daysUntilDate(r.next_renewal_date);
      lines.push(
        `- ${r.title} (${r.category}) provider=${r.provider ?? "—"} project=${r.project_name ?? "shared"} cost=${r.currency} ${r.cost_amount}/${r.billing_cycle} due=${r.next_renewal_date} (${days ?? "?"}d) autoRenew=${r.auto_renew ? "yes" : "no"}`
      );
    }
  }

  if (incidents.length > 0) {
    lines.push("", "RECENT INCIDENTS:");
    for (const inc of incidents) {
      lines.push(
        `- ${inc.checked_at} ${inc.project_name}: ${inc.status.toUpperCase()} http=${inc.http_status ?? "—"} latency=${inc.latency_ms ?? "—"}ms ${inc.error_message ?? ""}`
      );
    }
  }

  return lines.join("\n");
}

function sanitizeErrorMessage(raw: string, apiKey: string | null): string {
  let msg = raw || "AI provider request failed";
  if (apiKey && apiKey.length >= 6) {
    msg = msg.split(apiKey).join("[REDACTED]");
  }
  return msg.slice(0, 400);
}

function textOrThrow(text: string, hitTokenLimit: boolean, maxTokens: number): string {
  if (!text && hitTokenLimit) {
    throw new Error(
      `The model used all ${maxTokens} tokens before it could answer. Raise Max Tokens in Settings → AI Assistant.`
    );
  }
  return text || "(Empty response)";
}

// Temperature is only sent to custom endpoints: current OpenAI, Claude and Gemini models
// have deprecated it, and many of them reject requests that set it.
export async function callAiProvider(options: {
  config: StoredAiConfig;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  systemPromptOverride?: string;
  includeFleetContext?: boolean;
  timeoutMs?: number;
  maxTokensOverride?: number;
}): Promise<{ text: string; model: string; latencyMs: number }> {
  const { config, messages } = options;
  const provider = config.provider;
  const apiKey = config.api_key?.trim() || "";
  const isLocalCustom =
    provider === "custom" &&
    Boolean(
      config.base_url &&
        /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(
          config.base_url
        )
    );

  if (!apiKey && !isLocalCustom) {
    throw new Error(
      `No API key configured for ${AI_PROVIDER_PRESETS[provider].label}. Add one in Settings → AI Assistant.`
    );
  }

  const baseSystem = (
    options.systemPromptOverride ||
    config.system_prompt ||
    DEFAULT_SYSTEM_PROMPT
  ).trim();
  const useContext =
    options.includeFleetContext ?? config.include_fleet_context;
  const systemText = useContext
    ? `${baseSystem}\n\n${await buildFleetContextSnapshot()}`
    : baseSystem;

  const maxTokens = options.maxTokensOverride ?? config.max_tokens;
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? 55_000
  );
  const start = performance.now();

  try {
    if (provider === "anthropic") {
      const base = (
        config.base_url || AI_PROVIDER_PRESETS.anthropic.defaultBaseUrl
      ).replace(/\/+$/, "");
      const res = await fetch(`${base}/messages`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: config.model,
          max_tokens: maxTokens,
          system: systemText,
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        content?: Array<{ type?: string; text?: string }>;
        stop_reason?: string;
        error?: { message?: string };
        model?: string;
      };
      if (!res.ok) {
        throw new Error(
          sanitizeErrorMessage(
            json.error?.message || `Anthropic HTTP ${res.status}`,
            apiKey
          )
        );
      }
      const text = (json.content ?? [])
        .filter((c) => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text)
        .join("\n")
        .trim();
      return {
        text: textOrThrow(text, json.stop_reason === "max_tokens", maxTokens),
        model: json.model || config.model,
        latencyMs: Math.round(performance.now() - start),
      };
    }

    if (provider === "gemini") {
      const base = (
        config.base_url || AI_PROVIDER_PRESETS.gemini.defaultBaseUrl
      ).replace(/\/+$/, "");
      const url = `${base}/models/${encodeURIComponent(config.model)}:generateContent`;
      const res = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents: messages.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.content }],
          })),
          generationConfig: { maxOutputTokens: maxTokens },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
          finishReason?: string;
        }>;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(
          sanitizeErrorMessage(
            json.error?.message || `Gemini HTTP ${res.status}`,
            apiKey
          )
        );
      }
      const text = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? "")
        .join("")
        .trim();
      return {
        text: textOrThrow(
          text,
          json.candidates?.[0]?.finishReason === "MAX_TOKENS",
          maxTokens
        ),
        model: config.model,
        latencyMs: Math.round(performance.now() - start),
      };
    }

    // OpenAI and OpenAI-Compatible custom endpoints
    const base = (
      config.base_url || AI_PROVIDER_PRESETS[provider].defaultBaseUrl
    ).replace(/\/+$/, "");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers,
      body: JSON.stringify({
        model: config.model,
        ...(provider === "custom"
          ? { temperature: config.temperature, max_tokens: maxTokens }
          : { max_completion_tokens: maxTokens }),
        messages: [
          { role: "system", content: systemText },
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      error?: { message?: string };
      model?: string;
    };
    if (!res.ok) {
      throw new Error(
        sanitizeErrorMessage(
          json.error?.message || `Provider HTTP ${res.status}`,
          apiKey
        )
      );
    }
    const text = textOrThrow(
      json.choices?.[0]?.message?.content?.trim() || "",
      json.choices?.[0]?.finish_reason === "length",
      maxTokens
    );
    return {
      text,
      model: json.model || config.model,
      latencyMs: Math.round(performance.now() - start),
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("AI request timed out. Check your endpoint and try again.");
    }
    throw new Error(
      sanitizeErrorMessage(
        err instanceof Error ? err.message : "AI request failed",
        apiKey
      )
    );
  } finally {
    clearTimeout(timeout);
  }
}
