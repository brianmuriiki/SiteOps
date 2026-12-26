import { NextResponse } from "next/server";
import { getLastAlert, isAlertEmailReady } from "@/lib/alerts";
import { requireApiAuth } from "@/lib/auth";
import { getSettings, updateSettings } from "@/lib/db";
import { syncScheduler } from "@/lib/scheduler";
import { settingsUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  return NextResponse.json({
    settings: await getSettings(),
    alertEmailReady: isAlertEmailReady(),
    lastAlert: await getLastAlert(),
  });
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = settingsUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const settings = await updateSettings(parsed.data);
  void syncScheduler();
  return NextResponse.json({ settings });
}
