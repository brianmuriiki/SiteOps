import { NextResponse } from "next/server";
import { sendPendingAlerts } from "@/lib/alerts";
import { requireApiAuth } from "@/lib/auth";
import { runAllProjectChecks } from "@/lib/checker";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  let projectIds: number[] | undefined;
  try {
    const body = (await request.json()) as { projectIds?: unknown };
    if (Array.isArray(body?.projectIds)) {
      projectIds = body.projectIds
        .map((x) => Number(x))
        .filter((x) => Number.isInteger(x) && x > 0);
    }
  } catch {
    // empty body means check all enabled
  }

  const outcome = await runAllProjectChecks(projectIds);
  const alerts = await sendPendingAlerts();
  return NextResponse.json({ ...outcome, alerts });
}
