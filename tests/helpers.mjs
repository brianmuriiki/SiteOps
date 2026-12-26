// Runs the production build on a free port with a throwaway database.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NEXT_BIN = path.join(ROOT, "node_modules/next/dist/bin/next");
export const PASSWORD = "test-password-1";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function makeDataDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "siteops-test-"));
}

export function removeDataDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** Starts the app and waits for "Ready" without sending it any request. */
export async function startApp(dataDir, extraEnv = {}) {
  const env = { ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" };
  // Never let a developer's real configuration reach the tests
  for (const key of [
    "TURSO_DATABASE_URL",
    "TURSO_AUTH_TOKEN",
    "LIBSQL_URL",
    "LIBSQL_AUTH_TOKEN",
    "ADMIN_USERNAME",
    "CRON_SECRET",
    "RESEND_API_KEY",
    "RESEND_BASE_URL",
    "ALERT_EMAIL_FROM",
    "VERCEL_PROJECT_PRODUCTION_URL",
    "ADMIN_PASSWORD",
    "SITEOPS_ENCRYPTION_KEY",
    "SITEOPS_COOKIE_SECURE",
    "SITEOPS_TRUST_PROXY",
    "VERCEL",
    "VERCEL_ENV",
  ]) {
    env[key] = "";
  }
  env.SITEOPS_DB_PATH = path.join(dataDir, "siteops.db");
  Object.assign(env, extraEnv);

  const port = await freePort();
  const child = spawn(
    process.execPath,
    [NEXT_BIN, "start", "-p", String(port), "-H", "127.0.0.1"],
    { cwd: ROOT, env }
  );
  const exited = new Promise((resolve) => child.once("exit", resolve));
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));

  const deadline = Date.now() + 30_000;
  while (!/Ready/.test(log)) {
    if (child.exitCode !== null || Date.now() > deadline) {
      child.kill("SIGKILL");
      throw new Error(`App did not start:\n${log}`);
    }
    await sleep(50);
  }

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    async stop() {
      child.kill("SIGTERM");
      const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
      await exited;
      clearTimeout(timer);
    },
  };
}

export async function request(baseUrl, method, url, { body, cookie, headers = {} } = {}) {
  const res = await fetch(baseUrl + url, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, json: await res.json() };
}

/** Creates the admin account and returns an authenticated request function. */
export async function setupAdmin(baseUrl) {
  const res = await request(baseUrl, "POST", "/api/auth/setup", {
    body: { username: "admin", password: PASSWORD },
  });
  if (res.status !== 201) throw new Error(`Setup failed: ${res.status}`);
  const cookie = res.headers.getSetCookie()[0].split(";")[0];
  return Object.assign(
    (method, url, body) => request(baseUrl, method, url, { body, cookie }),
    { cookie }
  );
}

export async function startStub(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}
