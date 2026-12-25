import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DB_PATH =
  process.env.SITEOPS_DB_PATH || path.join(process.cwd(), "data", "siteops.db");
const SECRET_FILE_PATH = path.join(path.dirname(DB_PATH), ".siteops-secret");

let cachedKey: Buffer | null = null;

function getEncryptionKey(): Buffer {
  if (cachedKey) return cachedKey;

  const envSecret = process.env.SITEOPS_ENCRYPTION_KEY?.trim();
  if (envSecret) {
    cachedKey = crypto.createHash("sha256").update(envSecret).digest();
    return cachedKey;
  }

  const dir = path.dirname(SECRET_FILE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  if (fs.existsSync(SECRET_FILE_PATH)) {
    const raw = fs.readFileSync(SECRET_FILE_PATH, "utf8").trim();
    if (raw.length >= 32) {
      cachedKey = crypto.createHash("sha256").update(raw).digest();
      return cachedKey;
    }
  }

  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(SECRET_FILE_PATH, generated, { mode: 0o600 });
  cachedKey = crypto.createHash("sha256").update(generated).digest();
  return cachedKey;
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64url")}:${authTag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptSecret(payload: string): string | null {
  try {
    const parts = payload.split(":");
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const key = getEncryptionKey();
    const iv = Buffer.from(ivB64, "base64url");
    const authTag = Buffer.from(tagB64, "base64url");
    const encrypted = Buffer.from(dataB64, "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

export function maskApiKey(key: string | null | undefined): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}
