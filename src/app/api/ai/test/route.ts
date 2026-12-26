import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { callAiProvider, getStoredAiConfig } from "@/lib/ai";
import { isSameAiTarget } from "@/lib/types";
import { aiTestSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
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

  const saved = await getStoredAiConfig();
  const input = parsed.data;
  const nextProvider = input.provider ?? saved.provider;
  const nextBaseUrl =
    input.base_url !== undefined ? input.base_url : saved.base_url;
  const hasNewKey = Boolean(input.api_key && input.api_key.trim().length > 0);

  // Never send the stored API key to a different provider or base URL
  const targetChanged = !isSameAiTarget(
    { provider: nextProvider, base_url: nextBaseUrl },
    saved
  );

  if (targetChanged && !hasNewKey) {
    const isLocalCustom =
      nextProvider === "custom" &&
      Boolean(
        nextBaseUrl &&
          /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(
            nextBaseUrl
          )
      );
    if (!isLocalCustom) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Enter an API key when testing a different provider or base URL.",
        },
        { status: 400 }
      );
    }
  }

  const candidateConfig = {
    ...saved,
    provider: nextProvider,
    model: input.model ?? saved.model,
    base_url: nextBaseUrl,
    api_key: hasNewKey
      ? input.api_key!.trim()
      : targetChanged
      ? null
      : saved.api_key,
  };

  try {
    const result = await callAiProvider({
      config: candidateConfig,
      messages: [{ role: "user", content: "Reply with exactly: SiteOps AI connected." }],
      systemPromptOverride: "You are a connectivity test endpoint.",
      includeFleetContext: false,
      timeoutMs: 15_000,
      maxTokensOverride: 2048, // leaves room for reasoning models to think first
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
