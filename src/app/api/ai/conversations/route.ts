import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { listAiConversations } from "@/lib/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  return NextResponse.json({ conversations: await listAiConversations() });
}
