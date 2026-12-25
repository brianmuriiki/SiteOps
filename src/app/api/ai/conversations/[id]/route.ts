import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getAiConversationMessages } from "@/lib/ai";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  const db = getDb();
  const conv = db
    .prepare("SELECT id, title, created_at, updated_at FROM ai_conversations WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;

  if (!conv) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  return NextResponse.json({
    conversation: {
      id: Number(conv.id),
      title: String(conv.title),
      created_at: String(conv.created_at),
      updated_at: String(conv.updated_at),
    },
    messages: getAiConversationMessages(id),
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  const db = getDb();
  const res = db.prepare("DELETE FROM ai_conversations WHERE id = ?").run(id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
