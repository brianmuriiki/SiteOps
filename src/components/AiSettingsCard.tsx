"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  KeyRound,
  Save,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { useToast } from "./Toast";
import { apiFetch } from "@/lib/api-client";
import {
  AI_PROVIDER_PRESETS,
  DEFAULT_AI_MAX_TOKENS,
  MAX_AI_MAX_TOKENS,
  isSameAiTarget,
  type AiConfigPublic,
  type AiProvider,
} from "@/lib/types";

export function AiSettingsCard() {
  const { toast } = useToast();
  const [provider, setProvider] = useState<AiProvider>("openai");
  const [model, setModel] = useState(AI_PROVIDER_PRESETS.openai.defaultModel);
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [maskedKey, setMaskedKey] = useState<string | null>(null);
  const [savedTarget, setSavedTarget] = useState<{
    provider: AiProvider;
    base_url: string | null;
  } | null>(null);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [temperature, setTemperature] = useState(0.4);
  const [maxTokens, setMaxTokens] = useState(DEFAULT_AI_MAX_TOKENS);
  const [includeContext, setIncludeContext] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const loadConfig = useCallback(async () => {
    try {
      const res = await apiFetch("/api/ai/config", { cache: "no-store" });
      const json = (await res.json()) as { config?: AiConfigPublic };
      if (!json.config) return;
      const c = json.config;
      setProvider(c.provider);
      setModel(c.model);
      setBaseUrl(c.base_url ?? "");
      setHasKey(c.has_api_key);
      setMaskedKey(c.api_key_masked);
      setSavedTarget({ provider: c.provider, base_url: c.base_url });
      setSystemPrompt(c.system_prompt ?? "");
      setTemperature(c.temperature);
      setMaxTokens(c.max_tokens);
      setIncludeContext(c.include_fleet_context);
    } catch {
      toast("Failed to load AI configuration", "error");
    }
  }, [toast]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleProviderChange = (next: AiProvider) => {
    setProvider(next);
    setModel(AI_PROVIDER_PRESETS[next].defaultModel);
    if (next === "custom" && !baseUrl) {
      setBaseUrl(AI_PROVIDER_PRESETS.custom.defaultBaseUrl);
    } else if (next !== "custom") {
      setBaseUrl("");
    }
    setTestResult(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setTestResult(null);
    try {
      const res = await apiFetch("/api/ai/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model: model.trim(),
          base_url: baseUrl.trim() || null,
          api_key: apiKeyInput.trim() || undefined,
          system_prompt: systemPrompt.trim() || null,
          temperature,
          max_tokens: maxTokens,
          include_fleet_context: includeContext,
        }),
      });
      const json = (await res.json()) as {
        config?: AiConfigPublic;
        error?: string;
      };
      if (!res.ok || !json.config) {
        toast(json.error || "Could not save AI settings", "error");
        return;
      }
      setHasKey(json.config.has_api_key);
      setMaskedKey(json.config.api_key_masked);
      setSavedTarget({
        provider: json.config.provider,
        base_url: json.config.base_url,
      });
      setApiKeyInput("");
      if (hasKey && !json.config.has_api_key) {
        toast("Saved. Provider or URL changed, so the old API key was removed", "info");
      } else {
        toast("AI Assistant configuration saved (encrypted at rest)", "success");
      }
    } catch {
      toast("Network error saving AI config", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    if (!confirm("Remove the saved API key?")) return;
    const res = await apiFetch("/api/ai/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider,
        model: model.trim() || AI_PROVIDER_PRESETS[provider].defaultModel,
        base_url: baseUrl.trim() || null,
        clear_api_key: true,
        system_prompt: systemPrompt.trim() || null,
        temperature,
        max_tokens: maxTokens,
        include_fleet_context: includeContext,
      }),
    });
    if (res.ok) {
      setHasKey(false);
      setMaskedKey(null);
      setApiKeyInput("");
      setTestResult(null);
      toast("Saved API key cleared", "info");
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiFetch("/api/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model: model.trim(),
          base_url: baseUrl.trim() || null,
          api_key: apiKeyInput.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        latencyMs?: number;
        model?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setTestResult({
          ok: false,
          message: json.error || "Connection test failed",
        });
      } else {
        setTestResult({
          ok: true,
          message: `Connected to ${json.model} in ${json.latencyMs}ms`,
        });
      }
    } catch {
      setTestResult({ ok: false, message: "Network error during connection test" });
    } finally {
      setTesting(false);
    }
  };

  const preset = AI_PROVIDER_PRESETS[provider];
  const keepsSavedKey =
    hasKey &&
    savedTarget !== null &&
    isSameAiTarget({ provider, base_url: baseUrl.trim() || null }, savedTarget);

  return (
    <section
      id="ai-config"
      className="surface-card rounded-lg overflow-hidden lg:col-span-2"
    >
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
          <h2
            className="text-xs font-semibold uppercase tracking-tight"
            style={{ color: "var(--text-secondary)" }}
          >
            AI Assistant & API Keys
          </h2>
          {hasKey ? (
            <span
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
              style={{ backgroundColor: "var(--up-soft)", color: "var(--up-text)" }}
            >
              <CheckCircle2 className="h-2.5 w-2.5" /> KEY SET
            </span>
          ) : (
            <span
              className="inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor: "var(--warn-soft)",
                color: "var(--warn-text)",
              }}
            >
              NOT CONFIGURED
            </span>
          )}
        </div>
        <Link
          href="/assistant"
          className="text-[11px] font-medium hover:underline"
          style={{ color: "var(--accent-text)" }}
        >
          Open AI Assistant →
        </Link>
      </div>

      <form onSubmit={handleSave} className="p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="block">
            <span
              className="block text-[11px] font-medium mb-1"
              style={{ color: "var(--text-secondary)" }}
            >
              Provider
            </span>
            <select
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value as AiProvider)}
              className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
            >
              {(Object.keys(AI_PROVIDER_PRESETS) as AiProvider[]).map((p) => (
                <option key={p} value={p}>
                  {AI_PROVIDER_PRESETS[p].label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span
              className="block text-[11px] font-medium mb-1"
              style={{ color: "var(--text-secondary)" }}
            >
              Model ID
            </span>
            <input
              required
              value={model}
              onChange={(e) => setModel(e.target.value)}
              list={`ai-models-${provider}`}
              placeholder={preset.defaultModel}
              className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
            />
            {preset.models.length > 0 && (
              <datalist id={`ai-models-${provider}`}>
                {preset.models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            )}
          </label>

          <label className="block">
            <span
              className="block text-[11px] font-medium mb-1"
              style={{ color: "var(--text-secondary)" }}
            >
              Base URL {provider === "custom" ? "(required)" : "(optional override)"}
            </span>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={preset.defaultBaseUrl}
              className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <label className="block md:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <span
                className="text-[11px] font-medium flex items-center gap-1"
                style={{ color: "var(--text-secondary)" }}
              >
                <KeyRound className="h-3 w-3" /> API Key
              </span>
              {hasKey && maskedKey && (
                <span
                  className="text-[10px] font-mono flex items-center gap-1.5"
                  style={{ color: "var(--text-muted)" }}
                >
                  Saved: {maskedKey}
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="inline-flex items-center gap-0.5 hover:opacity-100 opacity-80 cursor-pointer"
                    style={{ color: "var(--down-text)" }}
                  >
                    <Trash2 className="h-2.5 w-2.5" /> Clear
                  </button>
                </span>
              )}
            </div>
            <input
              type="password"
              autoComplete="off"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={
                keepsSavedKey
                  ? "Leave blank to keep existing encrypted key"
                  : hasKey
                    ? "Enter a key for this provider (the saved one will be removed)"
                    : preset.keyPlaceholder
              }
              className="input-field w-full rounded-md px-2.5 py-1.5 text-xs font-mono"
            />
            <p className="text-[10px] mt-1" style={{ color: "var(--text-muted)" }}>
              Encrypted with AES-256-GCM in SQLite. Never sent back to the browser.
              Changing provider or base URL clears an existing saved key unless you enter a new one.
            </p>
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            {provider === "custom" && (
              <label className="block">
                <span
                  className="block text-[11px] font-medium mb-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Temp ({temperature})
                </span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="2"
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  className="input-field w-full rounded-md px-2 py-1.5 text-xs font-mono"
                />
              </label>
            )}
            <label className={provider === "custom" ? "block" : "block col-span-2"}>
              <span
                className="block text-[11px] font-medium mb-1"
                style={{ color: "var(--text-secondary)" }}
              >
                Max Tokens
              </span>
              <input
                type="number"
                step="1"
                min="64"
                max={MAX_AI_MAX_TOKENS}
                value={maxTokens}
                onChange={(e) => setMaxTokens(Number(e.target.value))}
                className="input-field w-full rounded-md px-2 py-1.5 text-xs font-mono"
              />
            </label>
          </div>
        </div>

        <label className="block">
          <span
            className="block text-[11px] font-medium mb-1"
            style={{ color: "var(--text-secondary)" }}
          >
            Custom System Instructions (optional)
          </span>
          <textarea
            rows={2}
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            placeholder="Default: concise DevOps & site management assistant aware of your fleet, SSL expiry, and renewals."
            className="input-field w-full rounded-md px-2.5 py-1.5 text-xs"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(e) => setIncludeContext(e.target.checked)}
            />
            <span>Include live fleet context (projects, status, SSL & renewals) by default</span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5" style={{ color: "var(--warn)" }} />
              {testing ? "Testing..." : "Test Connection"}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving..." : "Save AI Config"}
            </button>
          </div>
        </div>

        {testResult && (
          <div
            className="rounded-md px-3 py-2 text-xs font-mono"
            style={{
              backgroundColor: testResult.ok ? "var(--up-soft)" : "var(--down-soft)",
              color: testResult.ok ? "var(--up-text)" : "var(--down-text)",
              border: `1px solid ${testResult.ok ? "var(--up)" : "var(--down)"}`,
            }}
          >
            {testResult.ok ? "✓ " : "✕ "}
            {testResult.message}
          </div>
        )}
      </form>
    </section>
  );
}
