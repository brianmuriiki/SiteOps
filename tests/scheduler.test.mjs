import assert from "node:assert/strict";
import { test } from "node:test";
import {
  makeDataDir,
  removeDataDir,
  setupAdmin,
  sleep,
  startApp,
  startStub,
} from "./helpers.mjs";

// Slow by nature: one minute is the shortest interval the app allows.
test("automatic checks resume after a restart without any visitor", async (t) => {
  let hits = 0;
  const stub = await startStub((_req, res) => {
    hits += 1;
    res.end();
  });
  t.after(() => stub.close());
  const dataDir = makeDataDir();
  t.after(() => removeDataDir(dataDir));

  const first = await startApp(dataDir);
  try {
    const api = await setupAdmin(first.baseUrl);
    await api("POST", "/api/projects", { name: "Watched", primary_url: stub.url });
    await api("PATCH", "/api/settings", {
      auto_check_enabled: true,
      check_interval_minutes: 1,
    });
  } finally {
    await first.stop();
  }

  hits = 0;
  const second = await startApp(dataDir); // startApp sends no requests
  try {
    const deadline = Date.now() + 75_000;
    while (hits === 0 && Date.now() < deadline) await sleep(250);
    assert.ok(hits > 0, "no check ran within 75s of the restart");
  } finally {
    await second.stop();
  }
});
