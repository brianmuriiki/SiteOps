import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let cachedDbPath: string | null = null;
let cachedEphemeral = false;

function ensureWritableDir(dir: string): boolean {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    } else {
      try {
        fs.chmodSync(dir, 0o700);
      } catch {
        // ignore unsupported chmod
      }
    }
    fs.accessSync(dir, fs.constants.W_OK | fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

export function isServerlessEnvironment(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.NETLIFY
  );
}

export function resolveDbPath(): string {
  if (cachedDbPath) return cachedDbPath;

  const explicit = process.env.SITEOPS_DB_PATH?.trim();
  if (explicit) {
    const dir = path.dirname(explicit);
    ensureWritableDir(dir);
    cachedDbPath = explicit;
    cachedEphemeral = dir.startsWith(os.tmpdir());
    return cachedDbPath;
  }

  if (isServerlessEnvironment()) {
    const tmpDir = path.join(os.tmpdir(), "siteops");
    ensureWritableDir(tmpDir);
    cachedDbPath = path.join(tmpDir, "siteops.db");
    cachedEphemeral = true;
    return cachedDbPath;
  }

  const localDir = path.join(process.cwd(), "data");
  if (ensureWritableDir(localDir)) {
    cachedDbPath = path.join(localDir, "siteops.db");
    cachedEphemeral = false;
    return cachedDbPath;
  }

  // Fallback for read-only container filesystems
  const fallbackDir = path.join(os.tmpdir(), "siteops");
  ensureWritableDir(fallbackDir);
  cachedDbPath = path.join(fallbackDir, "siteops.db");
  cachedEphemeral = true;
  return cachedDbPath;
}

export function resolveSecretFilePath(): string {
  return path.join(path.dirname(resolveDbPath()), ".siteops-secret");
}

export function isEphemeralStorage(): boolean {
  resolveDbPath();
  return cachedEphemeral;
}
