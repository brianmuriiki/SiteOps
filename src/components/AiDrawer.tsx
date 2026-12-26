"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bot, Maximize2, Send, Settings, Sparkles, X } from "lucide-react";
import { AiMessageBody } from "./AiMessageBody";
import { useToast } from "./Toast";
import { apiFetch } from "@/lib/api-client";
import type { AiConfigPublic, AiMessage } from "@/lib/types";

export function AiDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [config, setConfig] = useState<AiConfigPublic | null>(null);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    apiFetch("/api/ai/config", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { config?: AiConfigPublic }) => {
        if (d.config) setConfig(d.config);
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  if (!open) return null;

  const isLocalCustom =
    config?.provider === "custom" &&
    Boolean(
      config.base_url &&
        /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(
          config.base_url
        )
    );
  const ready = Boolean(config?.has_api_key || isLocalCustom);

  const send = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    setInput("");
    setSending(true);
    const temp: AiMessage = {
      id: -1, // replaced by the saved message; only one is pending at a time
      conversation_id: conversationId ?? 0,
      role: "user",
      content,
      model: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, temp]);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: conversationId,
          message: content,
          include_fleet_context: config?.include_fleet_context ?? true,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        conversation_id?: number;
        user_message?: AiMessage;
        assistant_message?: AiMessage;
      };
      if (!res.ok || !json.assistant_message) {
        setMessages((prev) => prev.filter((m) => m.id !== temp.id));
        toast(json.error || "AI request failed", "error");
        setInput(content);
        return;
      }
      setConversationId(json.conversation_id ?? conversationId);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== temp.id),
        json.user_message!,
        json.assistant_message!,
      ]);
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== temp.id));
      toast("Network error", "error");
      setInput(content);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex justify-end"
      style={{ backgroundColor: "rgba(3, 6, 12, 0.55)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full flex flex-col border-l shadow-2xl"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-strong)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="h-12 px-3.5 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="h-4 w-4 shrink-0" style={{ color: "var(--accent)" }} />
            <div className="min-w-0">
              <div className="text-xs font-semibold leading-none">Quick AI</div>
              <div
                className="text-[10px] font-mono truncate mt-0.5"
                style={{ color: "var(--text-muted)" }}
              >
                {config ? config.model : "Loading..."}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Link
              href="/settings#ai-config"
              onClick={onClose}
              className="p-1.5 rounded hover:opacity-80"
              style={{ color: "var(--text-secondary)" }}
              title="Configure API keys"
            >
              <Settings className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/assistant"
              onClick={onClose}
              className="p-1.5 rounded hover:opacity-80"
              style={{ color: "var(--text-secondary)" }}
              title="Open full AI Assistant"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded hover:opacity-80 cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
              aria-label="Close AI drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {!ready && config ? (
            <div className="py-10 text-center space-y-3">
              <Bot className="h-8 w-8 mx-auto opacity-50" style={{ color: "var(--accent)" }} />
              <p className="text-xs px-4" style={{ color: "var(--text-secondary)" }}>
                Add an OpenAI, Anthropic, Gemini, or custom API key in Settings to activate your assistant.
              </p>
              <Link
                href="/settings#ai-config"
                onClick={onClose}
                className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
              >
                <Settings className="h-3.5 w-3.5" /> Configure API Keys
              </Link>
            </div>
          ) : messages.length === 0 ? (
            <div className="space-y-2 pt-2">
              <p className="text-[11px] mb-2" style={{ color: "var(--text-muted)" }}>
                Fleet-aware quick prompts:
              </p>
              {[
                "What needs attention right now?",
                "Summarize renewals due in the next 30 days.",
                "Any SSL certs expiring soon?",
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => send(q)}
                  className="btn-ghost w-full text-left rounded-md px-2.5 py-2 text-[11px] cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-lg px-2.5 py-2 text-xs ${
                  m.role === "user" ? "ml-8 whitespace-pre-wrap" : "mr-4"
                }`}
                style={
                  m.role === "user"
                    ? {
                        backgroundColor: "var(--accent-soft)",
                        border: "1px solid var(--accent)",
                      }
                    : {
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-subtle)",
                      }
                }
              >
                {m.role === "assistant" ? (
                  <AiMessageBody content={m.content} />
                ) : (
                  m.content
                )}
              </div>
            ))
          )}
          {sending && (
            <div className="text-[11px] font-mono" style={{ color: "var(--text-muted)" }}>
              Thinking...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="p-2.5 border-t flex items-center gap-2 shrink-0"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-elevated)",
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={!ready || sending}
            placeholder={ready ? "Ask SiteOps AI..." : "Configure API key first"}
            className="input-field flex-1 rounded-md px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            disabled={!ready || sending || !input.trim()}
            className="btn-primary p-2 rounded-md cursor-pointer"
            aria-label="Send message"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
