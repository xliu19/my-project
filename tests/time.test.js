import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { addDays, isoWeekdayOf, minutesToHm, parseHm, splitAbsMinutes, zonedParts } from "../server/time.js";

describe("time helpers", () => {
  it("parses and formats HH:MM", () => {
    assert.equal(parseHm("08:00"), 480);
    assert.equal(parseHm("00:00"), 0);
    assert.equal(parseHm("23:59"), 23 * 60 + 59);
    assert.equal(minutesToHm(480), "08:00");
    assert.equal(minutesToHm(-5), "23:55");
    assert.equal(minutesToHm(1440), "00:00");
  });

  it("adds calendar days", () => {
    assert.equal(addDays("2026-08-25", 1), "2026-08-26");
    assert.equal(addDays("2026-08-31", 1), "2026-09-01");
    assert.equal(addDays("2026-08-25", -1), "2026-08-24");
  });

  it("splits absolute minutes across midnight", () => {
    assert.deepEqual(splitAbsMinutes("2026-08-25", 480), { date: "2026-08-25", hm: "08:00" });
    assert.deepEqual(splitAbsMinutes("2026-08-25", -5), { date: "2026-08-24", hm: "23:55" });
    assert.deepEqual(splitAbsMinutes("2026-08-25", 1440), { date: "2026-08-26", hm: "00:00" });
    assert.deepEqual(splitAbsMinutes("2026-08-25", 1435), { date: "2026-08-25", hm: "23:55" });
  });

  it("reads Asia/Shanghai wall clock", () => {
    const parts = zonedParts(new Date("2026-08-25T07:55:00+08:00"));
    assert.equal(parts.ymd, "2026-08-25");
    assert.equal(parts.hm, "07:55");
    assert.equal(parts.isoWeekday, 2);
  });

  it("maps ymd to ISO weekday (Mon=1)", () => {
    assert.equal(isoWeekdayOf("2026-08-24"), 1);
    assert.equal(isoWeekdayOf("2026-08-25"), 2);
    assert.equal(isoWeekdayOf("2026-08-30"), 7);
  });
});
