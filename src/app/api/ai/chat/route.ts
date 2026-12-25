import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  callAiProvider,
  getAiConversationMessages,
  getStoredAiConfig,
} from "@/lib/ai";
import { getDb } from "@/lib/db";
import { aiChatSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = aiChatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid message" },
      { status: 400 }
    );
  }

  const db = getDb();
  const config = getStoredAiConfig();
  const now = new Date().toISOString();

  let conversationId = parsed.data.conversation_id ?? null;
  if (conversationId) {
    const exists = db
      .prepare("SELECT id FROM ai_conversations WHERE id = ?")
      .get(conversationId);
    if (!exists) {
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }
  } else {
    const title = parsed.data.message.replace(/\s+/g, " ").trim().slice(0, 64);
    const created = db
      .prepare(
        "INSERT INTO ai_conversations (title, created_at, updated_at) VALUES (?, ?, ?)"
      )
      .run(title || "New Chat", now, now);
    conversationId = Number(created.lastInsertRowid);
  }

  // Gather prior turns before calling provider
  const priorMessages = getAiConversationMessages(conversationId).slice(-16);
  const outgoing = [
    ...priorMessages.map((m) => ({ role: m.role, content: m.content })),
    { role: "user" as const, content: parsed.data.message },
  ];

  // Call AI provider first so failed requests don't leave broken dangling user turns
  let aiResult: { text: string; model: string; latencyMs: number };
  try {
    aiResult = await callAiProvider({
      config,
      messages: outgoing,
      includeFleetContext: parsed.data.include_fleet_context,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "AI request failed",
        conversation_id: conversationId,
      },
      { status: 400 }
    );
  }

  const insertMsg = db.prepare(
    "INSERT INTO ai_messages (conversation_id, role, content, model, created_at) VALUES (?, ?, ?, ?, ?)"
  );
  const userInsert = insertMsg.run(
    conversationId,
    "user",
    parsed.data.message,
    null,
    now
  );
  const assistantNow = new Date().toISOString();
  const assistantInsert = insertMsg.run(
    conversationId,
    "assistant",
    aiResult.text,
    aiResult.model,
    assistantNow
  );

  db.prepare("UPDATE ai_conversations SET updated_at = ? WHERE id = ?").run(
    assistantNow,
    conversationId
  );

  return NextResponse.json({
    conversation_id: conversationId,
    latencyMs: aiResult.latencyMs,
    user_message: {
      id: Number(userInsert.lastInsertRowid),
      conversation_id: conversationId,
      role: "user",
      content: parsed.data.message,
      model: null,
      created_at: now,
    },
    assistant_message: {
      id: Number(assistantInsert.lastInsertRowid),
      conversation_id: conversationId,
      role: "assistant",
      content: aiResult.text,
      model: aiResult.model,
      created_at: assistantNow,
    },
  });
}
