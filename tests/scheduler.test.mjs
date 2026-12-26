import assert from "node:assert/strict";
import { test } from "node:test";
import {
  makeDataDir,
  removeDataDir,
  request,
  setupAdmin,
  sleep,
  startApp,
} from "./helpers.mjs";

// Slow by nature: one minute is the shortest interval the app allows.
test("automatic checks resume after a restart without any visitor", async (t) => {
  const dataDir = makeDataDir();
  t.after(() => removeDataDir(dataDir));

  let cookie;
  const first = await startApp(dataDir);
  try {
    const api = await setupAdmin(first.baseUrl);
    cookie = api.cookie;
    // Local addresses can't be checked, so use a name that never resolves: the check
    // fails, but it is recorded.
    await api("POST", "/api/projects", {
      name: "Watched",
      primary_url: "http://siteops-test.invalid/",
    });
    await api("PATCH", "/api/settings", {
      auto_check_enabled: true,
      check_interval_minutes: 1,
    });
  } finally {
    await first.stop();
  }

  const second = await startApp(dataDir); // startApp sends no requests
  try {
    // Ask only once, after a check is due: opening the app could start the scheduler
    await sleep(66_000);
    const res = await request(second.baseUrl, "GET", "/api/projects/1", { cookie });
    assert.equal(res.status, 200);
    assert.equal(res.json.checks.length, 1, "no check ran after the restart");
  } finally {
    await second.stop();
  }
});
