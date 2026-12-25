import { NextResponse } from "next/server";
import {
  createSession,
  hasAdminUser,
  hashPasswordAsync,
  setSessionCookie,
  verifySameOrigin,
} from "@/lib/auth";
import { dbGet, dbRun } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { seedDemoData } from "@/lib/seed";
import { setupSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request);
  const limit = checkRateLimit(`setup:${ip}`, 10, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many setup attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  if (await hasAdminUser()) {
    return NextResponse.json(
      { error: "Admin account is already configured." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = setupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const { username, password, loadDemo } = parsed.data;
  const now = new Date().toISOString();
  const hash = await hashPasswordAsync(password);

  // Conditional single-admin insert works atomically on both local SQLite and Turso HTTP
  const existing = await dbGet("SELECT COUNT(*) as count FROM admin_users");
  if (Number(existing?.count ?? 0) > 0) {
    return NextResponse.json(
      { error: "Admin account is already configured." },
      { status: 403 }
    );
  }

  const result = await dbRun(
    `INSERT INTO admin_users (username, password_hash, created_at, updated_at)
     SELECT ?, ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM admin_users)`,
    [username, hash, now, now]
  );

  if (result.changes === 0) {
    return NextResponse.json(
      { error: "Admin account is already configured." },
      { status: 403 }
    );
  }

  const userId = result.lastInsertRowid;

  if (loadDemo) {
    await seedDemoData();
  }

  const { token, expiresAt } = await createSession(userId);
  const response = NextResponse.json(
    { ok: true, user: { id: userId, username } },
    { status: 201 }
  );
  setSessionCookie(response, token, expiresAt, request);
  return response;
}
