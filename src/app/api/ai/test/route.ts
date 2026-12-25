import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { callAiProvider, getStoredAiConfig } from "@/lib/ai";
import { aiTestSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    // allow empty body to test saved config
  }

  const parsed = aiTestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid test input" },
      { status: 400 }
    );
  }

  const saved = getStoredAiConfig();
  const input = parsed.data;
  const candidateConfig = {
    ...saved,
    provider: input.provider ?? saved.provider,
    model: input.model ?? saved.model,
    base_url:
      input.base_url !== undefined
        ? input.base_url?.trim() || null
        : saved.base_url,
    api_key:
      input.api_key && input.api_key.trim().length > 0
        ? input.api_key.trim()
        : saved.api_key,
  };

  try {
    const result = await callAiProvider({
      config: candidateConfig,
      messages: [{ role: "user", content: "Reply with exactly: SiteOps AI connected." }],
      systemPromptOverride: "You are a connectivity test endpoint.",
      includeFleetContext: false,
      timeoutMs: 15_000,
      maxTokensOverride: 64,
    });
    return NextResponse.json({
      ok: true,
      model: result.model,
      latencyMs: result.latencyMs,
      reply: result.text.slice(0, 120),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Connection test failed",
      },
      { status: 400 }
    );
  }
}
