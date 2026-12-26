import { NextResponse } from "next/server";
import { explainNoAlert, sendPendingAlerts } from "@/lib/alerts";
import { requireApiAuth } from "@/lib/auth";
import { runProjectCheck } from "@/lib/checker";
import { getProjectById } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  try {
    const result = await runProjectCheck(id);
    const alerts = await sendPendingAlerts();
    if (!alerts.sent && !alerts.error) alerts.note = await explainNoAlert(id);
    const project = await getProjectById(id);
    return NextResponse.json({ result, project, alerts });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Health check failed" },
      { status: 400 }
    );
  }
}
