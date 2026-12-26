import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  callAiProvider,
  getAiConversationMessages,
  getStoredAiConfig,
} from "@/lib/ai";
import { dbGet, dbRun } from "@/lib/db";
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

  const config = await getStoredAiConfig();
  const now = new Date().toISOString();

  const isNewConversation = !parsed.data.conversation_id;
  let conversationId = parsed.data.conversation_id ?? null;
  if (conversationId) {
    const exists = await dbGet(
      "SELECT id FROM ai_conversations WHERE id = ?",
      [conversationId]
    );
    if (!exists) {
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }
  } else {
    const title = parsed.data.message.replace(/\s+/g, " ").trim().slice(0, 64);
    const created = await dbRun(
      "INSERT INTO ai_conversations (title, created_at, updated_at) VALUES (?, ?, ?)",
      [title || "New Chat", now, now]
    );
    conversationId = created.lastInsertRowid;
  }

  const priorMessages = (await getAiConversationMessages(conversationId)).slice(
    -16
  );
  const outgoing = [
    ...priorMessages.map((m) => ({ role: m.role, content: m.content })),
    { role: "user" as const, content: parsed.data.message },
  ];

  let aiResult: { text: string; model: string; latencyMs: number };
  try {
    aiResult = await callAiProvider({
      config,
      messages: outgoing,
      includeFleetContext: parsed.data.include_fleet_context,
    });
  } catch (err) {
    if (isNewConversation) {
      await dbRun("DELETE FROM ai_conversations WHERE id = ?", [
        conversationId,
      ]).catch(() => {});
    }
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "AI request failed",
        conversation_id: isNewConversation ? null : conversationId,
      },
      { status: 400 }
    );
  }

  const userInsert = await dbRun(
    "INSERT INTO ai_messages (conversation_id, role, content, model, created_at) VALUES (?, ?, ?, ?, ?)",
    [conversationId, "user", parsed.data.message, null, now]
  );
  const assistantNow = new Date().toISOString();
  const assistantInsert = await dbRun(
    "INSERT INTO ai_messages (conversation_id, role, content, model, created_at) VALUES (?, ?, ?, ?, ?)",
    [conversationId, "assistant", aiResult.text, aiResult.model, assistantNow]
  );

  await dbRun("UPDATE ai_conversations SET updated_at = ? WHERE id = ?", [
    assistantNow,
    conversationId,
  ]);

  return NextResponse.json({
    conversation_id: conversationId,
    latencyMs: aiResult.latencyMs,
    user_message: {
      id: userInsert.lastInsertRowid,
      conversation_id: conversationId,
      role: "user",
      content: parsed.data.message,
      model: null,
      created_at: now,
    },
    assistant_message: {
      id: assistantInsert.lastInsertRowid,
      conversation_id: conversationId,
      role: "assistant",
      content: aiResult.text,
      model: aiResult.model,
      created_at: assistantNow,
    },
  });
}
