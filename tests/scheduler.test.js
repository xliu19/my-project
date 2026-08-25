import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildShiftReminders,
  getDueReminders,
  getUpcomingReminders,
  tick,
  todayShifts,
} from "../server/scheduler.js";
import { defaultState, createMemoryStore } from "../server/store.js";
import { DEFAULT_CLOCK_IN_TEMPLATE, renderTemplate } from "../server/templates.js";

function stateWith(overrides = {}) {
  const state = defaultState();
  return {
    ...state,
    ...overrides,
    settings: { ...state.settings, ...(overrides.settings || {}) },
    weeklySchedule: { ...state.weeklySchedule, ...(overrides.weeklySchedule || {}) },
  };
}

describe("shift reminder math", () => {
  it("reminds 5 minutes before a same-day shift", () => {
    const shift = { id: "a", name: "早班", startTime: "08:00", endTime: "16:00" };
    const [clockIn, clockOut] = buildShiftReminders("2026-08-25", shift, {
      clockInLeadMinutes: 5,
      clockOutLeadMinutes: 5,
      clockInTemplate: DEFAULT_CLOCK_IN_TEMPLATE,
      clockOutTemplate: "x",
    });
    assert.equal(clockIn.fireStamp, "2026-08-25T07:55");
    assert.equal(clockOut.fireStamp, "2026-08-25T15:55");
    assert.match(clockIn.message, /早班/);
    assert.match(clockIn.message, /08:00/);
  });

  it("treats end 00:00 as next midnight", () => {
    const shift = { id: "b", name: "中班", startTime: "16:00", endTime: "00:00" };
    const [clockIn, clockOut] = buildShiftReminders("2026-08-29", shift, {
      clockInLeadMinutes: 5,
      clockOutLeadMinutes: 5,
      clockInTemplate: "in",
      clockOutTemplate: "out",
    });
    assert.equal(clockIn.fireStamp, "2026-08-29T15:55");
    assert.equal(clockOut.fireStamp, "2026-08-29T23:55");
  });

  it("rolls overnight clock-in to the previous day", () => {
    const shift = { id: "c", name: "晚班", startTime: "00:00", endTime: "08:00" };
    const [clockIn, clockOut] = buildShiftReminders("2026-08-30", shift, {
      clockInLeadMinutes: 5,
      clockOutLeadMinutes: 5,
      clockInTemplate: "in",
      clockOutTemplate: "out",
    });
    assert.equal(clockIn.fireStamp, "2026-08-29T23:55");
    assert.equal(clockOut.fireStamp, "2026-08-30T07:55");
  });

  it("handles a crossing-midnight late shift", () => {
    const shift = { id: "d", name: "夜班", startTime: "22:00", endTime: "06:00" };
    const [clockIn, clockOut] = buildShiftReminders("2026-08-24", shift, {
      clockInLeadMinutes: 10,
      clockOutLeadMinutes: 0,
      clockInTemplate: "in",
      clockOutTemplate: "out",
    });
    assert.equal(clockIn.fireStamp, "2026-08-24T21:50");
    assert.equal(clockOut.fireStamp, "2026-08-25T06:00");
  });
});

describe("due reminders from weekly schedule", () => {
  it("fires Tuesday morning clock-in at 07:55", () => {
    const due = getDueReminders(new Date("2026-08-25T07:55:00+08:00"), stateWith());
    assert.equal(due.length, 1);
    assert.equal(due[0].shift.name, "早班");
    assert.equal(due[0].type, "clock_in");
  });

  it("fires Saturday mid-shift clock-out at 23:55", () => {
    const due = getDueReminders(new Date("2026-08-29T23:55:00+08:00"), stateWith());
    assert.ok(due.some((item) => item.shift.name === "中班" && item.type === "clock_out"));
  });

  it("fires Sunday night clock-in the evening before", () => {
    const due = getDueReminders(new Date("2026-08-29T23:55:00+08:00"), stateWith());
    assert.ok(due.some((item) => item.shift.name === "晚班" && item.type === "clock_in"));
  });

  it("does not fire when disabled", () => {
    const due = getDueReminders(
      new Date("2026-08-25T07:55:00+08:00"),
      stateWith({ settings: { enabled: false } }),
    );
    assert.equal(due.length, 0);
  });

  it("lists upcoming reminders after now", () => {
    const upcoming = getUpcomingReminders(new Date("2026-08-25T10:00:00+08:00"), stateWith(), {
      limit: 3,
    });
    assert.equal(upcoming[0].fireStamp, "2026-08-25T15:55");
    assert.equal(upcoming[0].type, "clock_out");
  });

  it("marks today's shift as ongoing", () => {
    const rows = todayShifts(new Date("2026-08-25T10:00:00+08:00"), stateWith());
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "ongoing");
    assert.equal(rows[0].shift.name, "早班");
  });
});

describe("tick sending", () => {
  it("sends once and writes a log", async () => {
    const store = createMemoryStore(stateWith({ settings: { webhookUrl: "https://example.com/hook" } }));
    const sent = [];
    const send = async (url, content, opts) => {
      sent.push({ url, content, opts });
      return { ok: true };
    };
    const now = new Date("2026-08-25T07:55:00+08:00");
    const first = await tick(store, { now, send });
    const second = await tick(store, { now, send });
    assert.equal(first.fired.length, 1);
    assert.equal(first.fired[0].status, "sent");
    assert.equal(second.fired.length, 0);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].opts.mentionAll, true);
    assert.match(sent[0].content, /@所有人/);

    const state = await store.read();
    assert.equal(state.logs[0].shiftName, "早班");
  });

  it("logs skipped when webhook is missing", async () => {
    const store = createMemoryStore(stateWith({ settings: { webhookUrl: "" } }));
    const send = async () => ({ ok: false, skipped: true, error: "未配置群机器人 Webhook" });
    const result = await tick(store, { now: new Date("2026-08-25T07:55:00+08:00"), send });
    assert.equal(result.fired[0].status, "skipped");
  });
});

describe("templates", () => {
  it("fills placeholders", () => {
    const text = renderTemplate("请{type}：{shift} {start}-{end}", {
      shift: { name: "早班", startTime: "08:00", endTime: "16:00" },
      type: "clock_in",
    });
    assert.equal(text, "请上班：早班 08:00-16:00");
  });
});
