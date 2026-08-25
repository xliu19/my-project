import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/index.js";
import { createMemoryStore, defaultState } from "../server/store.js";

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

describe("http api", () => {
  it("returns today and upcoming from default schedule", async () => {
    const store = createMemoryStore(defaultState());
    const app = createApp({
      store,
      send: async () => ({ ok: true }),
    });
    const { server, base } = await listen(app);
    try {
      const res = await fetch(`${base}/api/state`);
      assert.equal(res.ok, true);
      const data = await res.json();
      assert.ok(Array.isArray(data.shifts));
      assert.equal(data.shifts[0].name, "早班");
      assert.ok(data.settings.timezone);
    } finally {
      server.close();
    }
  });

  it("saves weekly schedule and fires cron at punch reminder time", async () => {
    const sent = [];
    const store = createMemoryStore({
      ...defaultState(),
      settings: {
        ...defaultState().settings,
        webhookUrl: "https://example.com/hook",
      },
    });
    const app = createApp({
      store,
      send: async (url, content) => {
        sent.push({ url, content });
        return { ok: true };
      },
    });
    const { server, base } = await listen(app);
    try {
      const saved = await fetch(`${base}/api/state`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weeklySchedule: { 2: ["shift-morning"] },
        }),
      });
      assert.equal(saved.ok, true);

      const cron = await fetch(`${base}/api/cron`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ now: "2026-08-25T07:55:00+08:00" }),
      });
      const body = await cron.json();
      assert.equal(body.fired.length, 1);
      assert.equal(sent.length, 1);
      assert.match(sent[0].content, /上班打卡/);
    } finally {
      server.close();
    }
  });
});
