import { NextResponse } from "next/server";
import {
  createSession,
  deleteAllSessionsForUser,
  hashPasswordAsync,
  requireApiAuth,
  setSessionCookie,
  verifyPasswordAsync,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { checkRateLimit, clearRateLimit } from "@/lib/rate-limit";
import { changePasswordSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth.error) return auth.error;

  const limitKey = `password:${auth.user.id}`;
  const limit = checkRateLimit(limitKey, 6, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many password attempts. Please wait and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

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

  const ok = row
    ? await verifyPasswordAsync(parsed.data.currentPassword, row.password_hash)
    : false;
  if (!row || !ok) {
    return NextResponse.json(
      { error: "Current password is incorrect" },
      { status: 400 }
    );
  }

  clearRateLimit(limitKey);
  const now = new Date().toISOString();
  const nextHash = await hashPasswordAsync(parsed.data.newPassword);
  db.prepare(
    "UPDATE admin_users SET password_hash = ?, updated_at = ? WHERE id = ?"
  ).run(nextHash, now, auth.user.id);

  // Rotate all sessions and issue a fresh cookie for this browser
  deleteAllSessionsForUser(auth.user.id);
  const { token, expiresAt } = createSession(auth.user.id);
  const response = NextResponse.json({ ok: true });
  setSessionCookie(response, token, expiresAt, request);
  return response;
}
