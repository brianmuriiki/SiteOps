import assert from "node:assert/strict";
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

let app;
let api;
let dataDir;

before(async () => {
  dataDir = makeDataDir();
  // Trusting the proxy header lets the login tests act as many different clients
  app = await startApp(dataDir, { SITEOPS_TRUST_PROXY: "true" });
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
