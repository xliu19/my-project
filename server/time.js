/** 中国常用时区：无夏令时，按日历分钟计算即可。 */

export const DEFAULT_TZ = "Asia/Shanghai";

const WEEKDAY_TO_ISO = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export const WEEKDAY_LABELS = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export function zonedParts(date = new Date(), timeZone = DEFAULT_TZ) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const parts = {};
  for (const { type, value } of fmt.formatToParts(date)) {
    if (type !== "literal") parts[type] = value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    isoWeekday: WEEKDAY_TO_ISO[parts.weekday],
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
    hm: `${parts.hour}:${parts.minute}`,
  };
}

export function parseHm(hm) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(hm || "").trim());
  if (!match) throw new Error(`无效时间：${hm}`);
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`无效时间：${hm}`);
  }
  return hour * 60 + minute;
}

export function minutesToHm(mins) {
  const normalized = ((mins % 1440) + 1440) % 1440;
  const hour = Math.floor(normalized / 60);
  const minute = normalized % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function addDays(ymd, days) {
  const [year, month, day] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isoWeekdayOf(ymd, timeZone = DEFAULT_TZ) {
  const noon = new Date(`${ymd}T12:00:00+08:00`);
  // 用中午避免时区边界；中国固定 UTC+8
  if (timeZone !== DEFAULT_TZ) {
    return zonedParts(new Date(`${ymd}T12:00:00Z`), timeZone).isoWeekday;
  }
  return zonedParts(noon, timeZone).isoWeekday;
}

/** 将工作日 00:00 起的绝对分钟拆成日期 + HH:MM（可为负，表示前一天）。 */
export function splitAbsMinutes(workDate, absMinutes) {
  const dayOffset = Math.floor(absMinutes / 1440);
  const mins = absMinutes - dayOffset * 1440;
  return {
    date: addDays(workDate, dayOffset),
    hm: minutesToHm(mins),
  };
}

export function stamp(date, hm) {
  return `${date}T${hm}`;
}

export function isSameMinute(left, right) {
  return left.date === right.date && left.hm === right.hm;
}
