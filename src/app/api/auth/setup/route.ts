import { NextResponse } from "next/server";
import {
  createSession,
  hasAdminUser,
  hashPassword,
  setSessionCookie,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { seedDemoData } from "@/lib/seed";
import { setupSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (hasAdminUser()) {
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
  const db = getDb();
  const now = new Date().toISOString();
  const hash = hashPassword(password);

  const result = db
    .prepare(
      "INSERT INTO admin_users (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)"
    )
    .run(username, hash, now, now);

  if (loadDemo) {
    seedDemoData();
  }

  const userId = Number(result.lastInsertRowid);
  const { token, expiresAt } = createSession(userId);
  const response = NextResponse.json(
    { ok: true, user: { id: userId, username } },
    { status: 201 }
  );
  setSessionCookie(response, token, expiresAt, request);
  return response;
}
