import {
  addDays,
  isoWeekdayOf,
  parseHm,
  splitAbsMinutes,
  stamp,
  zonedParts,
} from "./time.js";
import { reminderKey, renderTemplate } from "./templates.js";

function clampLead(minutes) {
  const n = Number(minutes);
  if (!Number.isFinite(n)) return 5;
  return Math.min(720, Math.max(0, Math.round(n)));
}

export function shiftDurationMinutes(shift) {
  const startMin = parseHm(shift.startTime);
  let endMin = parseHm(shift.endTime);
  if (endMin <= startMin) endMin += 24 * 60;
  return endMin - startMin;
}

export function buildShiftReminders(workDate, shift, settings) {
  const startMin = parseHm(shift.startTime);
  let endMin = parseHm(shift.endTime);
  if (endMin <= startMin) endMin += 24 * 60;

  const inLead = clampLead(settings.clockInLeadMinutes);
  const outLead = clampLead(settings.clockOutLeadMinutes);
  const clockInAt = splitAbsMinutes(workDate, startMin - inLead);
  const clockOutAt = splitAbsMinutes(workDate, endMin - outLead);
  const startAt = splitAbsMinutes(workDate, startMin);
  const endAt = splitAbsMinutes(workDate, endMin);

  return [
    {
      type: "clock_in",
      workDate,
      shift,
      fireDate: clockInAt.date,
      fireHm: clockInAt.hm,
      fireStamp: stamp(clockInAt.date, clockInAt.hm),
      startStamp: stamp(startAt.date, startAt.hm),
      endStamp: stamp(endAt.date, endAt.hm),
      key: reminderKey(workDate, shift.id, "clock_in"),
      message: renderTemplate(settings.clockInTemplate, { shift, type: "clock_in" }),
    },
    {
      type: "clock_out",
      workDate,
      shift,
      fireDate: clockOutAt.date,
      fireHm: clockOutAt.hm,
      fireStamp: stamp(clockOutAt.date, clockOutAt.hm),
      startStamp: stamp(startAt.date, startAt.hm),
      endStamp: stamp(endAt.date, endAt.hm),
      key: reminderKey(workDate, shift.id, "clock_out"),
      message: renderTemplate(settings.clockOutTemplate, { shift, type: "clock_out" }),
    },
  ];
}

export function shiftsOnWeekday(state, isoWeekday) {
  const ids = state.weeklySchedule[String(isoWeekday)] || [];
  const byId = new Map(state.shifts.map((s) => [s.id, s]));
  return ids.map((id) => byId.get(id)).filter((s) => s && s.enabled !== false);
}

export function remindersForWorkDate(workDate, state) {
  const weekday = isoWeekdayOf(workDate, state.settings.timezone);
  const shifts = shiftsOnWeekday(state, weekday);
  return shifts.flatMap((shift) => buildShiftReminders(workDate, shift, state.settings));
}

export function collectReminders(anchorYmd, state, { daysBack = 1, daysForward = 8 } = {}) {
  const items = [];
  for (let offset = -daysBack; offset <= daysForward; offset += 1) {
    items.push(...remindersForWorkDate(addDays(anchorYmd, offset), state));
  }
  items.sort((a, b) => a.fireStamp.localeCompare(b.fireStamp));
  return items;
}

export function getDueReminders(now, state) {
  if (!state.settings.enabled) return [];
  const parts = zonedParts(now, state.settings.timezone);
  const nowStamp = stamp(parts.ymd, parts.hm);
  return collectReminders(parts.ymd, state).filter((item) => item.fireStamp === nowStamp);
}

export function getUpcomingReminders(now, state, { limit = 12 } = {}) {
  const parts = zonedParts(now, state.settings.timezone);
  const nowStamp = stamp(parts.ymd, parts.hm);
  const upcoming = collectReminders(parts.ymd, state).filter((item) => item.fireStamp >= nowStamp);
  return upcoming.slice(0, limit);
}

export function todayShifts(now, state) {
  const parts = zonedParts(now, state.settings.timezone);
  const weekday = isoWeekdayOf(parts.ymd, state.settings.timezone);
  const nowStamp = stamp(parts.ymd, parts.hm);
  return shiftsOnWeekday(state, weekday).map((shift) => {
    const [clockIn, clockOut] = buildShiftReminders(parts.ymd, shift, state.settings);
    let status = "upcoming";
    if (nowStamp >= clockOut.endStamp) status = "ended";
    else if (nowStamp >= clockIn.startStamp) status = "ongoing";
    return {
      shift,
      workDate: parts.ymd,
      status,
      clockIn,
      clockOut,
    };
  });
}

function pruneSentKeys(sentKeys, olderThanYmd) {
  const next = {};
  for (const [key, meta] of Object.entries(sentKeys || {})) {
    const workDate = key.split("|")[0];
    if (workDate && workDate >= olderThanYmd) next[key] = meta;
  }
  return next;
}

export async function tick(store, { now = new Date(), send } = {}) {
  const fired = [];
  await store.update(async (state) => {
    const due = getDueReminders(now, state);
    const parts = zonedParts(now, state.settings.timezone);
    state.sentKeys = pruneSentKeys(state.sentKeys, addDays(parts.ymd, -3));

    for (const item of due) {
      if (state.sentKeys[item.key]) continue;
      const result = await send(state.settings.webhookUrl, item.message, {
        mentionAll: state.settings.mentionAll !== false,
      });
      const log = {
        id: `${item.key}@${item.fireStamp}`,
        sentAt: now.toISOString(),
        fireStamp: item.fireStamp,
        workDate: item.workDate,
        shiftId: item.shift.id,
        shiftName: item.shift.name,
        type: item.type,
        message: item.message,
        status: result.ok ? "sent" : result.skipped ? "skipped" : "failed",
        error: result.error || "",
      };
      state.logs.unshift(log);
      state.logs = state.logs.slice(0, 200);
      state.sentKeys[item.key] = { at: log.sentAt, status: log.status };
      fired.push(log);
    }
  });
  return { fired };
}
