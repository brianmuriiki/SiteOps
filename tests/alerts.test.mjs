import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, beforeEach, test } from "node:test";
import {
  makeDataDir,
  removeDataDir,
  request,
  setupAdmin,
  startApp,
  startStub,
} from "./helpers.mjs";

const DAY = 86_400_000;
let app;
let api;
let dataDir;
let mailServer;
let mails = [];
let mailStatus = 200;

const runChecks = async () =>
  (
    await request(app.baseUrl, "GET", "/api/cron/checks", {
      headers: { authorization: "Bearer cron" },
    })
  ).json;

function sql(statement, ...args) {
  const db = new DatabaseSync(path.join(dataDir, "siteops.db"));
  db.exec("PRAGMA busy_timeout = 5000");
  db.prepare(statement).run(...args);
  db.close();
}

// The name never resolves, so checks fail without leaving this machine
const addBrokenSite = async (name) =>
  (await api("POST", "/api/projects", { name, primary_url: "http://siteops-test.invalid/" })).json
    .project.id;

before(async () => {
  mailServer = await startStub((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      res.statusCode = mailStatus;
      res.setHeader("content-type", "application/json");
      if (mailStatus !== 200) return res.end('{"message":"quota reached"}');
      mails.push({ url: req.url, auth: req.headers.authorization, ...JSON.parse(body) });
      res.end('{"id":"1"}');
    });
  });
  dataDir = makeDataDir();
  app = await startApp(dataDir, {
    CRON_SECRET: "cron",
    RESEND_API_KEY: "re_test",
    RESEND_BASE_URL: mailServer.url,
  });
  api = await setupAdmin(app.baseUrl);
});

after(async () => {
  await app?.stop();
  mailServer?.close();
  removeDataDir(dataDir);
});

beforeEach(async () => {
  await api("POST", "/api/demo", { action: "clear" });
  await api("PATCH", "/api/settings", { auto_check_enabled: true, alert_email: "me@example.com" });
  mails = [];
  mailStatus = 200;
});

test("the test email needs a login and a valid address, and reports failures", async () => {
  const anonymous = await request(app.baseUrl, "POST", "/api/alerts/test", {
    body: { email: "me@example.com" },
  });
  assert.equal(anonymous.status, 401);
  assert.equal((await api("POST", "/api/alerts/test", { email: "nope" })).status, 400);
  assert.equal(mails.length, 0);

  assert.equal((await api("POST", "/api/alerts/test", { email: "me@example.com" })).status, 200);
  assert.equal(mails[0].url, "/emails");
  assert.equal(mails[0].auth, "Bearer re_test");
  assert.equal(mails[0].to, "me@example.com");

  mailStatus = 429;
  const failed = await api("POST", "/api/alerts/test", { email: "me@example.com" });
  assert.equal(failed.status, 400);
  assert.match(failed.json.error, /quota reached/);
});

test("one email when sites go down, and one when a site recovers", async () => {
  const id = await addBrokenSite("Alpha");
  await addBrokenSite("Beta");
  assert.equal((await runChecks()).alertsSent, 2);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].subject, "Down: Alpha (+1 more)");
  assert.match(mails[0].text, /Down: Alpha[^]*Down: Beta/);

  await runChecks();
  await api("POST", "/api/checks/run-all", {});
  assert.equal(mails.length, 1, "still down: nothing new to report");

  sql("UPDATE projects SET last_status = 'up' WHERE id = ?", id);
  await runChecks();
  assert.equal(mails.length, 2);
  assert.equal(mails[1].subject, "Back up: Alpha");
});

test("overlapping runs send an alert once", async () => {
  await addBrokenSite("Alpha");
  await Promise.all([runChecks(), runChecks(), runChecks()]);
  assert.equal(mails.length, 1);
});

test("a failed email is sent again on the next run", async () => {
  const id = await addBrokenSite("Alpha");
  mailStatus = 500;
  const failed = await runChecks();
  assert.equal(failed.checked, 1);
  assert.equal(failed.alertsSent, 0);
  assert.match(failed.alertError, /quota reached/);
  mailStatus = 200;
  await runChecks();
  assert.equal(mails[0]?.subject, "Down: Alpha");

  sql("UPDATE projects SET last_status = 'up' WHERE id = ?", id);
  mailStatus = 500;
  await runChecks();
  mailStatus = 200;
  await runChecks();
  assert.equal(mails[1]?.subject, "Back up: Alpha");
});

test("the result of sending is reported after a check and in Settings", async () => {
  const id = await addBrokenSite("Alpha");
  const lastAlert = async () => (await api("GET", "/api/settings")).json.lastAlert;

  mailStatus = 403;
  const failed = await api("POST", `/api/projects/${id}/check`);
  assert.equal(failed.status, 200, "a mail problem doesn't fail the check");
  assert.match(failed.json.alerts.error, /quota reached/);
  assert.match((await lastAlert()).error, /quota reached/);

  mailStatus = 200;
  const sent = await api("POST", "/api/checks/run-all", {});
  assert.deepEqual(sent.json.alerts, { sent: 1, to: "me@example.com" });
  const last = await lastAlert();
  assert.equal(last.error, undefined);
  assert.equal(last.subject, "Down: Alpha");
});

test("an alert that was reserved but never sent is picked up again", async () => {
  // What a run leaves behind when it is cut off before sending
  const id = await addBrokenSite("Alpha");
  const reserve = (minutesAgo) =>
    sql(
      "INSERT OR REPLACE INTO alert_log (kind, target_id, value, claimed_at) VALUES ('down', ?, 'x', ?)",
      id,
      new Date(Date.now() - minutesAgo * 60_000).toISOString()
    );
  const check = async () => (await api("POST", `/api/projects/${id}/check`, {})).json.alerts;

  reserve(0);
  assert.match((await check()).note, /another check is sending it/);
  assert.equal(mails.length, 0);
  reserve(3);
  assert.equal((await check()).sent, 1);
  assert.equal(mails[0].subject, "Down: Alpha");
});

test("a check on a site that is down says why it sent no alert", async () => {
  const id = await addBrokenSite("Alpha");
  const note = async () => (await api("POST", `/api/projects/${id}/check`, {})).json.alerts.note;
  await api("PATCH", "/api/settings", { alert_email: "" });
  assert.match(await note(), /no Alert Email is saved/);
  await api("PATCH", "/api/settings", { alert_email: "me@example.com" });
  await api("PATCH", `/api/projects/${id}`, { status_manual: "maintenance" });
  assert.match(await note(), /set to maintenance/);
  await api("PATCH", `/api/projects/${id}`, { status_manual: "active", check_enabled: false });
  assert.match(await note(), /checks are turned off/);
  await api("PATCH", `/api/projects/${id}`, { check_enabled: true });
  assert.equal(await note(), undefined, "sent now");
  assert.match(await note(), /Already alerted/);
  assert.equal(mails.length, 1);
});

test("a missing Resend key is reported, and the alert stays pending", async () => {
  const id = await addBrokenSite("Alpha");
  const noKeyApp = await startApp(dataDir); // same database, no RESEND_API_KEY
  try {
    const res = await request(noKeyApp.baseUrl, "POST", `/api/projects/${id}/check`, {
      cookie: api.cookie,
    });
    assert.match(res.json.alerts.error, /RESEND_API_KEY is not set/);
  } finally {
    await noKeyApp.stop();
  }
  await runChecks();
  assert.equal(mails[0]?.subject, "Down: Alpha");
});

test("certificates and renewals are reported once per expiry date", async () => {
  const { id } = (await api("POST", "/api/projects", { name: "Shop" })).json.project;
  const setCertificate = (days) =>
    sql(
      "UPDATE projects SET ssl_valid_to = ?, ssl_days_left = ? WHERE id = ?",
      new Date(Date.now() + days * DAY).toISOString(),
      days,
      id
    );
  const dateIn = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
  const renewal = { title: "Domain", cost_amount: 12, next_renewal_date: dateIn(5) };
  const created = (await api("POST", "/api/renewals", renewal)).json.renewal;
  await api("POST", "/api/renewals", { ...renewal, title: "Far", next_renewal_date: dateIn(90) });
  await api("POST", "/api/renewals", { ...renewal, title: "Paused", status: "paused" });
  setCertificate(10);

  await runChecks();
  await runChecks();
  assert.equal(mails.length, 1);
  assert.match(mails[0].text, /SSL certificate expires in 10 days: Shop/);
  assert.match(mails[0].text, /Renewal due in \d days: Domain/);
  assert.doesNotMatch(mails[0].text, /Far|Paused/);

  setCertificate(80); // renewed
  await api("PATCH", `/api/renewals/${created.id}`, { next_renewal_date: dateIn(370) });
  await runChecks();
  assert.equal(mails.length, 1);

  setCertificate(20); // a later certificate, now close to expiring itself
  await runChecks();
  assert.equal(mails.length, 2);
  assert.match(mails[1].subject, /SSL certificate expires in 20 days: Shop/);
});

test("nothing is sent for projects in maintenance, or without an alert address", async () => {
  const id = await addBrokenSite("Alpha");
  await api("PATCH", `/api/projects/${id}`, { status_manual: "maintenance" });
  await runChecks();
  assert.equal(mails.length, 0);

  await api("PATCH", `/api/projects/${id}`, { status_manual: "active" });
  await api("PATCH", "/api/settings", { alert_email: "" });
  await runChecks();
  assert.equal(mails.length, 0);
});
