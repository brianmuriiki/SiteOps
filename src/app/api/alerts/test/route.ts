import { NextResponse } from "next/server";
import { sendAlertEmail } from "@/lib/alerts";
import { requireApiAuth } from "@/lib/auth";
import { alertTestSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  const parsed = alertTestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  }

  try {
    await sendAlertEmail(
      parsed.data.email,
      "SiteOps test alert",
      "Email alerts are working. You'll get a message here when a site goes down or comes back, and before SSL certificates and renewals expire."
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Email not sent" },
      { status: 400 }
    );
  }
}
