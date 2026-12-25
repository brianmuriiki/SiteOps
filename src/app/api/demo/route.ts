import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { clearAllData, seedDemoData } from "@/lib/seed";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  let body: { action?: string } = {};
  try {
    body = (await request.json()) as { action?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (body.action === "seed") {
    const result = await seedDemoData();
    return NextResponse.json({ ok: true, ...result });
  }
  if (body.action === "clear") {
    await clearAllData();
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
