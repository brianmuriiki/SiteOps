"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bot,
  MessageSquarePlus,
  Send,
  Settings,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { AiMessageBody } from "./AiMessageBody";
import { useToast } from "./Toast";
import { apiFetch } from "@/lib/api-client";
import { formatRelativeTime } from "@/lib/format";
import {
  AI_PROVIDER_PRESETS,
  type AiConfigPublic,
  type AiConversation,
  type AiMessage,
  type Project,
} from "@/lib/types";

const QUICK_PROMPTS = [
  "Which sites or SSL certificates need my attention right now?",
  "Summarize my upcoming renewals and suggest ways to reduce costs.",
  "Create a quick troubleshooting checklist for any down or slow services.",
  "Give me an executive health & spend summary of my entire fleet.",
];

export function AiAssistantClient({ username }: { username: string }) {
  const { toast } = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [config, setConfig] = useState<AiConfigPublic | null>(null);
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [includeContext, setIncludeContext] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  // Identifies the chat on screen. It changes on every switch, so a slow response can tell
  // whether the chat it belongs to is still open.
  const viewRef = useRef<{ id: number | null }>({ id: null });
  const [pendingView, setPendingView] = useState<{ id: number | null } | null>(null);

  const loadBootstrap = useCallback(async () => {
    try {
      const [cfgRes, convRes, projRes] = await Promise.all([
        apiFetch("/api/ai/config", { cache: "no-store" }),
        apiFetch("/api/ai/conversations", { cache: "no-store" }),
        apiFetch("/api/projects", { cache: "no-store" }),
      ]);
      const cfgJson = (await cfgRes.json()) as { config?: AiConfigPublic };
      const convJson = (await convRes.json()) as { conversations?: AiConversation[] };
      const projJson = (await projRes.json()) as { projects?: Project[] };
      if (cfgJson.config) {
        setConfig(cfgJson.config);
        setIncludeContext(cfgJson.config.include_fleet_context);
      }
      setConversations(convJson.conversations ?? []);
      setProjects(projJson.projects ?? []);
    } catch {
      toast("Failed to load AI assistant", "error");
    }
  }, [toast]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  // A new chat has no id until its first reply, so once left it can't be told apart from
  // another new chat: stop showing it as "Thinking".
  const forgetUnsavedPendingChat = () =>
    setPendingView((pending) => (pending?.id === null ? null : pending));

  const selectConversation = async (id: number) => {
    const view = { id };
    viewRef.current = view;
    setActiveId(id);
    forgetUnsavedPendingChat();
    try {
      const res = await apiFetch(`/api/ai/conversations/${id}`, { cache: "no-store" });
      const json = (await res.json()) as { messages?: AiMessage[] };
      if (viewRef.current === view) setMessages(json.messages ?? []);
    } catch {
      if (viewRef.current === view) setMessages([]);
      toast("Could not load chat history", "error");
    }
  };

  const handleNewChat = () => {
    viewRef.current = { id: null };
    forgetUnsavedPendingChat();
    setActiveId(null);
    setMessages([]);
    setInput("");
  };

  const handleDeleteConversation = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Delete this conversation?")) return;
    const res = await apiFetch(`/api/ai/conversations/${id}`, { method: "DELETE" });
    if (res.ok) {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeId === id) {
        handleNewChat();
      }
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    setInput("");
    setSending(true);
    const view = viewRef.current;
    setPendingView(view);

    const tempUser: AiMessage = {
      id: -1, // replaced by the saved message; only one is pending at a time
      conversation_id: activeId ?? 0,
      role: "user",
      content,
      model: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUser]);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: activeId,
          message: content,
          include_fleet_context: includeContext,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        conversation_id?: number;
        user_message?: AiMessage;
        assistant_message?: AiMessage;
      };
      if (!res.ok || !json.assistant_message) {
        setMessages((prev) => prev.filter((m) => m.id !== tempUser.id));
        toast(json.error || "AI request failed", "error");
        setInput((current) => current || content);
        return;
      }

      const replyId = json.conversation_id ?? view.id;
      if (viewRef.current === view) {
        view.id = replyId;
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== tempUser.id),
          json.user_message!,
          json.assistant_message!,
        ]);
        setActiveId(replyId);
      } else if (replyId !== null && viewRef.current.id === replyId) {
        // Left this chat and came back while waiting: show it with the saved reply
        await selectConversation(replyId);
      } else {
        toast("The AI reply is ready in your other chat", "info");
      }

      // Refresh conversation list
      const convRes = await apiFetch("/api/ai/conversations", { cache: "no-store" });
      const convJson = (await convRes.json()) as { conversations?: AiConversation[] };
      setConversations(convJson.conversations ?? []);
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempUser.id));
      toast("Network error communicating with AI assistant", "error");
      setInput((current) => current || content);
    } finally {
      setSending(false);
      setPendingView(null);
    }
  };

  const isLocalCustom =
    config?.provider === "custom" &&
    Boolean(
      config.base_url &&
        /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(
          config.base_url
        )
    );
  const ready = Boolean(config?.has_api_key || isLocalCustom);

  return (
    <AppShell
      title="AI Assistant"
      subtitle="Ask about uptime, SSL expiry, renewals, hosting costs & troubleshooting"
      projects={projects}
      username={username}
      headerActions={
        <Link
          href="/settings#ai-config"
          className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px]"
        >
          <Settings className="h-3 w-3" />
          <span>API Keys</span>
        </Link>
      }
    >
      <div
        className="grid grid-cols-1 lg:grid-cols-4 gap-3"
        style={{ minHeight: "calc(100vh - 110px)" }}
      >
        {/* Conversations Rail */}
        <aside className="surface-card rounded-lg flex flex-col overflow-hidden max-h-[260px] lg:max-h-[calc(100vh-110px)]">
          <div
            className="p-2.5 border-b flex items-center justify-between gap-2"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span
              className="text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Conversations
            </span>
            <button
              type="button"
              onClick={handleNewChat}
              className="btn-ghost inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] cursor-pointer"
            >
              <MessageSquarePlus className="h-3 w-3" /> New
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
            {conversations.length === 0 ? (
              <div
                className="px-2 py-6 text-center text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                No chats yet
              </div>
            ) : (
              conversations.map((conv) => {
                const isActive = conv.id === activeId;
                return (
                  <div
                    key={conv.id}
                    onClick={() => selectConversation(conv.id)}
                    className="group flex items-center justify-between gap-2 px-2.5 py-2 rounded-md cursor-pointer transition-colors"
                    style={{
                      backgroundColor: isActive ? "var(--accent-soft)" : "transparent",
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className="text-[11px] font-medium truncate"
                        style={{
                          color: isActive ? "var(--accent-text)" : "var(--text-primary)",
                        }}
                      >
                        {conv.title}
                      </div>
                      <div
                        className="text-[10px] font-mono"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {formatRelativeTime(conv.updated_at)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteConversation(conv.id, e)}
                      className="opacity-0 group-hover:opacity-80 hover:!opacity-100 p-1 rounded cursor-pointer"
                      style={{ color: "var(--down-text)" }}
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Main Chat Surface */}
        <section className="surface-card rounded-lg lg:col-span-3 flex flex-col overflow-hidden min-h-[520px] lg:max-h-[calc(100vh-110px)]">
          {/* Status Header */}
          <div
            className="px-3.5 py-2 border-b flex flex-wrap items-center justify-between gap-2"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <div className="flex items-center gap-2 text-[11px]">
              <Sparkles className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
              {config ? (
                <span className="font-mono" style={{ color: "var(--text-secondary)" }}>
                  {AI_PROVIDER_PRESETS[config.provider].label} ·{" "}
                  <strong style={{ color: "var(--text-primary)" }}>{config.model}</strong>
                </span>
              ) : (
                <span style={{ color: "var(--text-muted)" }}>Loading provider...</span>
              )}
              {!ready && config && (
                <Link
                  href="/settings#ai-config"
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                  style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn-text)" }}
                >
                  Configure API Key →
                </Link>
              )}
            </div>

            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeContext}
                onChange={(e) => setIncludeContext(e.target.checked)}
              />
              <span style={{ color: "var(--text-secondary)" }}>Live fleet context</span>
            </label>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="max-w-xl mx-auto py-8 text-center">
                <div
                  className="h-10 w-10 rounded-xl mx-auto mb-3 flex items-center justify-center"
                  style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  <Sparkles className="h-5 w-5" />
                </div>
                <h2 className="text-sm font-semibold mb-1">
                  Your SiteOps AI Assistant
                </h2>
                <p
                  className="text-xs mb-5 leading-relaxed"
                  style={{ color: "var(--text-muted)" }}
                >
                  {ready
                    ? "Ask questions about your websites, uptime, SSL expirations, renewals, and hosting spend."
                    : "Add your OpenAI, Anthropic, Gemini, or custom API key in Settings to start chatting."}
                </p>

                {!ready && (
                  <div className="mb-5">
                    <Link
                      href="/settings#ai-config"
                      className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs"
                    >
                      <Settings className="h-3.5 w-3.5" /> Configure API Keys
                    </Link>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      disabled={!ready || sending}
                      className="btn-ghost rounded-lg p-2.5 text-[11px] leading-snug text-left cursor-pointer disabled:opacity-50"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-2.5 ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  {msg.role === "assistant" && (
                    <div
                      className="h-6 w-6 rounded-md shrink-0 flex items-center justify-center mt-0.5"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      <Bot className="h-3.5 w-3.5" />
                    </div>
                  )}
                  <div
                    className={`rounded-lg px-3 py-2 max-w-[85%] ${
                      msg.role === "user" ? "text-xs whitespace-pre-wrap" : ""
                    }`}
                    style={
                      msg.role === "user"
                        ? {
                            backgroundColor: "var(--accent-soft)",
                            border: "1px solid var(--accent)",
                            color: "var(--text-primary)",
                          }
                        : {
                            backgroundColor: "var(--bg-elevated)",
                            border: "1px solid var(--border-subtle)",
                          }
                    }
                  >
                    {msg.role === "assistant" ? (
                      <AiMessageBody content={msg.content} />
                    ) : (
                      msg.content
                    )}
                    {msg.model && (
                      <div
                        className="mt-1.5 font-mono text-[9px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {msg.model}
                      </div>
                    )}
                  </div>
                  {msg.role === "user" && (
                    <div
                      className="h-6 w-6 rounded-md shrink-0 flex items-center justify-center mt-0.5"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      <User className="h-3.5 w-3.5" />
                    </div>
                  )}
                </div>
              ))
            )}

            {sending && pendingView?.id === activeId && (
              <div className="flex gap-2.5 items-center text-xs" style={{ color: "var(--text-muted)" }}>
                <div
                  className="h-6 w-6 rounded-md flex items-center justify-center"
                  style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  <Bot className="h-3.5 w-3.5 animate-pulse" />
                </div>
                <span className="font-mono text-[11px]">Thinking...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-3 border-t flex items-end gap-2"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={
                ready
                  ? "Ask anything about your sites, SSL certs, costs, or errors... (Enter to send)"
                  : "Configure an API key in Settings to enable chat"
              }
              disabled={!ready || sending}
              className="input-field flex-1 rounded-md px-3 py-2 text-xs resize-none"
            />
            <button
              type="submit"
              disabled={!ready || sending || !input.trim()}
              className="btn-primary h-10 px-3.5 rounded-md inline-flex items-center gap-1.5 text-xs cursor-pointer shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
