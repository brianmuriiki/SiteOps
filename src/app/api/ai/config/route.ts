import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getPublicAiConfig, saveAiConfig } from "@/lib/ai";
import { aiConfigUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  return NextResponse.json({ config: await getPublicAiConfig() });
}

export async function PUT(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = aiConfigUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid AI configuration" },
      { status: 400 }
    );
  }

  const config = await saveAiConfig(parsed.data);
  return NextResponse.json({ config });
}
