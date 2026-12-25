import { NextResponse } from "next/server";
import {
  createSession,
  deleteAllSessionsForUser,
  hashPassword,
  requireApiAuth,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { changePasswordSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const db = getDb();
  const row = db
    .prepare("SELECT password_hash FROM admin_users WHERE id = ?")
    .get(auth.user.id) as { password_hash: string } | undefined;

  if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    return NextResponse.json(
      { error: "Current password is incorrect" },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  db.prepare(
    "UPDATE admin_users SET password_hash = ?, updated_at = ? WHERE id = ?"
  ).run(hashPassword(parsed.data.newPassword), now, auth.user.id);

  // Rotate all sessions and issue a fresh cookie for this browser
  deleteAllSessionsForUser(auth.user.id);
  const { token, expiresAt } = createSession(auth.user.id);
  const response = NextResponse.json({ ok: true });
  setSessionCookie(response, token, expiresAt, request);
  return response;
}
