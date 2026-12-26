import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, describe, test } from "node:test";
import {
  PASSWORD,
  makeDataDir,
  removeDataDir,
  request,
  setupAdmin,
  startApp,
  startStub,
} from "./helpers.mjs";

const CRON_SECRET = "test-cron-secret";

let app;
let api;
let dataDir;

before(async () => {
  dataDir = makeDataDir();
  // Trusting the proxy header lets the login tests act as many different clients
  app = await startApp(dataDir, {
    SITEOPS_TRUST_PROXY: "true",
    CRON_SECRET,
  });
  api = await setupAdmin(app.baseUrl);
});

after(async () => {
  await app?.stop();
  removeDataDir(dataDir);
});

describe("partial updates", () => {
  // Every value differs from the create default, so any reset is visible
  const project = {
    name: "Legacy API",
    type: "api",
    environment: "staging",
    status_manual: "archived",
    primary_url: "https://example.com",
    health_url: "https://example.com/health",
    repo_url: "https://example.com/repo",
    docs_url: "https://example.com/docs",
    admin_url: "https://example.com/admin",
    tags: ["client", "core"],
    provider: "Hetzner",
    tech_stack: "Go",
    description: "desc",
    notes: "notes",
    is_pinned: false,
    check_enabled: false,
    expected_status: 204,
  };
  const renewal = {
    title: "Domain",
    category: "domain",
    provider: "Namecheap",
    account_label: "main",
    cost_amount: 120,
    currency: "EUR",
    billing_cycle: "monthly",
    next_renewal_date: "2030-01-10",
    auto_renew: false,
    status: "paused",
    portal_url: "https://example.com/billing",
    notes: "notes",
  };

  const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k]]));

  test("pinning a project changes nothing else", async () => {
    const link = { label: "Billing", url: "https://example.com/b", category: "billing" };
    const created = await api("POST", "/api/projects", { ...project, links: [link] });
    assert.equal(created.status, 201);
    const { id } = created.json.project;

    const res = await api("PATCH", `/api/projects/${id}`, { is_pinned: true });
    assert.equal(res.status, 200);
    assert.deepEqual(pick(res.json.project, Object.keys(project)), {
      ...project,
      is_pinned: true,
    });
    assert.equal(res.json.project.links.length, 1);
  });

  test("renaming a renewal changes nothing else", async () => {
    const created = await api("POST", "/api/renewals", renewal);
    assert.equal(created.status, 201);
    const { id } = created.json.renewal;

    const res = await api("PATCH", `/api/renewals/${id}`, { title: "Renamed" });
    assert.equal(res.status, 200);
    assert.deepEqual(pick(res.json.renewal, Object.keys(renewal)), {
      ...renewal,
      title: "Renamed",
    });
  });

  test("a partial update can still clear a field", async () => {
    const created = await api("POST", "/api/projects", project);
    const res = await api("PATCH", `/api/projects/${created.json.project.id}`, {
      health_url: null,
      tags: [],
    });
    assert.equal(res.json.project.health_url, null);
    assert.deepEqual(res.json.project.tags, []);
  });

  test("creating with only required fields still applies defaults", async () => {
    const p = (await api("POST", "/api/projects", { name: "Minimal" })).json.project;
    assert.deepEqual(
      pick(p, ["type", "environment", "status_manual", "tags", "is_pinned", "check_enabled"]),
      {
        type: "website",
        environment: "production",
        status_manual: "active",
        tags: [],
        is_pinned: false,
        check_enabled: true,
      }
    );
    const r = (
      await api("POST", "/api/renewals", {
        title: "Minimal",
        cost_amount: 1,
        next_renewal_date: "2030-01-01",
      })
    ).json.renewal;
    assert.deepEqual(
      pick(r, ["category", "currency", "billing_cycle", "auto_renew", "status"]),
      {
        category: "hosting",
        currency: "USD",
        billing_cycle: "yearly",
        auto_renew: true,
        status: "active",
      }
    );
  });
});

describe("stored AI key", () => {
  const KEY = "sk-fake-key-1234567890";
  let stub;
  let received;

  before(async () => {
    stub = await startStub((req, res) => {
      received.push(req.headers);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: "hi" } }] }));
    });
  });
  after(() => stub?.close());

  const save = async (config) =>
    (await api("PUT", "/api/ai/config", { model: "m", ...config })).json.config;

  test("is kept when the provider and URL stay the same", async () => {
    received = [];
    const target = { provider: "custom", base_url: `${stub.url}/v1` };
    await save({ ...target, api_key: KEY });
    assert.equal((await save({ ...target, model: "other" })).has_api_key, true);
    assert.equal((await api("POST", "/api/ai/chat", { message: "hi" })).status, 200);
    assert.equal(received.at(-1).authorization, `Bearer ${KEY}`);
  });

  test("is not sent to a new URL", async () => {
    received = [];
    await save({ provider: "custom", base_url: `${stub.url}/v1`, api_key: KEY });
    const next = await save({ provider: "custom", base_url: `${stub.url}/other` });
    assert.equal(next.has_api_key, false);
    await api("POST", "/api/ai/chat", { message: "hi" });
    assert.equal(received.length, 1); // keyless localhost endpoints are allowed
    assert.ok(!JSON.stringify(received).includes(KEY));
  });

  test("is not sent to a new provider", async () => {
    received = [];
    await save({ provider: "custom", base_url: `${stub.url}/v1`, api_key: KEY });
    const next = await save({ provider: "anthropic", base_url: `${stub.url}/v1` });
    assert.equal(next.has_api_key, false);
    assert.equal((await api("POST", "/api/ai/chat", { message: "hi" })).status, 400);
    assert.equal(received.length, 0);
  });

  test("survives spelling out the provider's default URL", async () => {
    await save({ provider: "openai", base_url: null, api_key: KEY });
    const next = await save({ provider: "openai", base_url: "https://api.openai.com/v1/" });
    assert.equal(next.has_api_key, true);
  });
});

describe("AI requests", () => {
  let stub;
  let received;
  let reply;

  before(async () => {
    stub = await startStub((req, res) => {
      let raw = "";
      req.on("data", (d) => (raw += d));
      req.on("end", () => {
        received = { path: req.url, body: JSON.parse(raw) };
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(reply));
      });
    });
  });
  after(() => stub?.close());

  // `answer` and `cutOff` are what each API returns normally, and when thinking used up the limit
  const providers = {
    openai: {
      limit: (body) => body.max_completion_tokens,
      sendsTemperature: false,
      answer: { choices: [{ message: { content: "hi" }, finish_reason: "stop" }] },
      cutOff: { choices: [{ message: { content: "" }, finish_reason: "length" }] },
    },
    anthropic: {
      limit: (body) => body.max_tokens,
      sendsTemperature: false,
      answer: {
        content: [{ type: "thinking", thinking: "" }, { type: "text", text: "hi" }],
        stop_reason: "end_turn",
      },
      cutOff: { content: [{ type: "thinking", thinking: "" }], stop_reason: "max_tokens" },
    },
    gemini: {
      limit: (body) => body.generationConfig.maxOutputTokens,
      sendsTemperature: false,
      answer: { candidates: [{ content: { parts: [{ text: "hi" }] }, finishReason: "STOP" }] },
      cutOff: { candidates: [{ content: {}, finishReason: "MAX_TOKENS" }] },
    },
    custom: {
      limit: (body) => body.max_tokens,
      sendsTemperature: true,
      answer: { choices: [{ message: { content: "hi" }, finish_reason: "stop" }] },
      cutOff: { choices: [{ message: { content: null }, finish_reason: "length" }] },
    },
  };

  for (const [provider, expected] of Object.entries(providers)) {
    test(`${provider}: sends only parameters its current models accept`, async () => {
      await api("PUT", "/api/ai/config", {
        provider,
        model: "m",
        base_url: stub.url,
        api_key: "sk-fake-key",
        max_tokens: 4000,
      });
      reply = expected.answer;
      const res = await api("POST", "/api/ai/chat", { message: "hello" });
      assert.equal(res.status, 200);
      assert.equal(res.json.assistant_message.content, "hi");
      assert.equal(expected.limit(received.body), 4000);
      assert.equal(
        JSON.stringify(received.body).includes('"temperature"'),
        expected.sendsTemperature
      );
      if (provider === "openai") assert.ok(!("max_tokens" in received.body));
    });

    test(`${provider}: explains an answer lost to the token limit`, async () => {
      reply = expected.cutOff;
      const res = await api("POST", "/api/ai/chat", { message: "hello" });
      assert.equal(res.status, 400);
      assert.match(res.json.error, /4000 tokens.*Max Tokens/);
    });
  }
});

describe("health check targets", () => {
  for (const host of [
    "169.254.169.254",
    "[::ffff:169.254.169.254]",
    "[::ffff:a9fe:a9fe]",
    "[fd00:ec2::254]",
  ]) {
    test(`refuses cloud metadata address ${host}`, async () => {
      const created = await api("POST", "/api/projects", {
        name: "Metadata",
        primary_url: `http://${host}/`,
      });
      const res = await api("POST", `/api/projects/${created.json.project.id}/check`, {});
      assert.equal(res.status, 400);
      assert.match(res.json.error, /Blocked/);
    });
  }
});

test("malformed input is refused", async () => {
  for (const url of ["/api/import", "/api/demo"]) {
    for (const body of [null, [], "text"]) {
      assert.equal((await api("POST", url, body)).status, 400, `${url} ${JSON.stringify(body)}`);
    }
  }
  const renewal = { title: "A", cost_amount: 1, next_renewal_date: "2030-01-10" };
  assert.equal((await api("POST", "/api/renewals", { ...renewal, currency: "1$!" })).status, 400);
  assert.equal((await api("PATCH", "/api/settings", { currency: "1$!" })).status, 400);
});

describe("backup restore", () => {
  const byName = (list, key, name) => list.filter((x) => x[key] === name);
  const restore = async () => {
    const projects = byName((await api("GET", "/api/projects")).json.projects, "name", "Shop");
    const renewals = byName((await api("GET", "/api/renewals")).json.renewals, "title", "Seat");
    return { projects, renewals };
  };

  test("keeps records that look alike, and adds nothing when repeated", async () => {
    const ids = [];
    for (const environment of ["production", "staging"]) {
      const res = await api("POST", "/api/projects", { name: "Shop", environment });
      ids.push(res.json.project.id);
    }
    const seat = { title: "Seat", cost_amount: 5, next_renewal_date: "2030-01-10" };
    for (const notes of ["first", "second"]) {
      await api("POST", "/api/renewals", { ...seat, project_id: ids[1], notes });
    }
    const backup = (await api("GET", "/api/export")).json;
    for (const id of ids) await api("DELETE", `/api/projects/${id}`);
    for (const r of (await restore()).renewals) await api("DELETE", `/api/renewals/${r.id}`);

    for (const attempt of ["restore", "repeat"]) {
      assert.equal((await api("POST", "/api/import", backup)).status, 200);
      const { projects, renewals } = await restore();
      assert.deepEqual(projects.map((p) => p.environment).sort(), ["production", "staging"], attempt);
      assert.deepEqual(renewals.map((r) => r.notes).sort(), ["first", "second"], attempt);
      const staging = projects.find((p) => p.environment === "staging");
      assert.ok(renewals.every((r) => r.project_id === staging.id), attempt);
    }
  });
});

test("costs in different currencies are not added together", async () => {
  const project = (await api("POST", "/api/projects", { name: "Costs" })).json.project;
  const renewal = { project_id: project.id, billing_cycle: "monthly", next_renewal_date: "2030-01-10" };
  await api("POST", "/api/renewals", { ...renewal, title: "A", cost_amount: 10, currency: "CHF" });
  await api("POST", "/api/renewals", { ...renewal, title: "B", cost_amount: 20, currency: "CHF" });
  await api("POST", "/api/renewals", { ...renewal, title: "C", cost_amount: 15000, currency: "JPY" });
  const expected = [
    { currency: "CHF", monthly: 30 },
    { currency: "JPY", monthly: 15000 },
  ];
  const summary = (await api("GET", "/api/monitoring/summary")).json;
  assert.deepEqual(summary.projects.find((p) => p.id === project.id).monthly_costs, expected);
  for (const total of expected) {
    assert.deepEqual(
      summary.kpis.monthlyCosts.find((t) => t.currency === total.currency),
      total
    );
  }
});

test("latency history covers the whole period", async () => {
  const { id } = (await api("POST", "/api/projects", { name: "History" })).json.project;
  const db = new DatabaseSync(path.join(dataDir, "siteops.db"));
  db.exec("PRAGMA busy_timeout = 5000; BEGIN");
  const insert = db.prepare(
    "INSERT INTO health_checks (project_id, checked_at, status, latency_ms) VALUES (?, ?, 'up', 50)"
  );
  const fiveMinutes = 300_000;
  for (let i = 1; i < 30 * 288; i++) {
    insert.run(id, new Date(Date.now() - i * fiveMinutes).toISOString());
  }
  db.exec("COMMIT");
  db.close();

  for (const [range, hours] of [["24h", 24], ["7d", 168], ["30d", 720]]) {
    const { latencyHistory } = (await api("GET", `/api/projects/${id}?range=${range}`)).json;
    const covered = (Date.now() - new Date(latencyHistory[0].checked_at)) / 3_600_000;
    assert.ok(covered > hours * 0.98, `${range} covers only ${covered.toFixed(1)}h`);
    assert.ok(latencyHistory.length > 150 && latencyHistory.length <= 201, `${latencyHistory.length} points`);
    assert.equal(latencyHistory[0].latency_ms, 50);
  }
});

describe("scheduled checks", () => {
  const run = (secret) =>
    request(app.baseUrl, "GET", "/api/cron/checks", {
      headers: secret === undefined ? {} : { authorization: `Bearer ${secret}` },
    });

  test("need the secret", async () => {
    for (const secret of [undefined, "", "wrong"]) assert.equal((await run(secret)).status, 401);
  });

  test("follow the settings, and check only what is due", async () => {
    // The name never resolves, so the check fails without leaving this machine
    const created = await api("POST", "/api/projects", {
      name: "Scheduled",
      primary_url: "http://siteops-test.invalid/",
    });
    const project = async () =>
      (await api("GET", `/api/projects/${created.json.project.id}`)).json.project;

    await api("PATCH", "/api/settings", { auto_check_enabled: false });
    assert.equal((await run(CRON_SECRET)).json.checked, 0);
    assert.equal((await project()).last_checked_at, null);

    await api("PATCH", "/api/settings", { auto_check_enabled: true, check_interval_minutes: 60 });
    const first = await run(CRON_SECRET);
    assert.equal(first.status, 200);
    assert.equal(first.json.remaining, 0);
    const checked = await project();
    assert.equal(checked.last_status, "down");
    assert.match(checked.last_error, /Domain name not found|DNS lookup failed/);

    await run(CRON_SECRET);
    assert.equal((await project()).last_checked_at, checked.last_checked_at);
    await api("PATCH", "/api/settings", { auto_check_enabled: false });
  });
});

describe("login", () => {
  const login = (password, ip, username = "admin") =>
    request(app.baseUrl, "POST", "/api/auth/login", {
      body: { username, password },
      headers: { "X-Forwarded-For": ip },
    });

  test("takes as long for an unknown username as for a real one", async () => {
    const times = { admin: [], nobody: [] };
    for (let i = 0; i < 9; i++) {
      for (const username of ["admin", "nobody"]) {
        const start = performance.now();
        const res = await login("wrong", `10.0.${username.length}.${i}`, username);
        times[username].push(performance.now() - start);
        assert.equal(res.status, 401);
      }
    }
    assert.equal((await login(PASSWORD, "10.0.0.1")).status, 200); // reset the count
    const median = (list) => list.sort((a, b) => a - b)[4];
    // Skipping the password hash made unknown usernames about 10x faster
    assert.ok(median(times.nobody) > median(times.admin) / 2, JSON.stringify(times));
  });

  // Keep the lockout test last: it uses up the login allowance of this server
  test("a successful login resets the count", async () => {
    for (let i = 0; i < 20; i++) {
      assert.equal((await login("wrong", `10.1.0.${i}`)).status, 401);
    }
    assert.equal((await login(PASSWORD, "10.1.1.1")).status, 200);
    for (let i = 0; i < 20; i++) {
      assert.equal((await login("wrong", `10.2.0.${i}`)).status, 401);
    }
    assert.equal((await login(PASSWORD, "10.2.1.1")).status, 200);
  });

  test("cannot be bypassed by rotating X-Forwarded-For", async () => {
    const statuses = [];
    for (let i = 0; i < 40; i++) {
      statuses.push((await login("wrong", `10.3.0.${i}`)).status);
    }
    assert.equal(statuses.filter((s) => s === 401).length, 30);
    const blocked = await login(PASSWORD, "10.3.1.1");
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  });
});
