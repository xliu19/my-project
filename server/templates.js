export const DEFAULT_CLOCK_IN_TEMPLATE =
  "@所有人\n【上班打卡】{shift} {start} 开始上班，请及时打卡。";

export const DEFAULT_CLOCK_OUT_TEMPLATE =
  "@所有人\n【下班打卡】{shift} {end} 结束下班，请及时打卡。";

export function renderTemplate(template, { shift, type }) {
  const typeLabel = type === "clock_in" ? "上班" : "下班";
  return String(template || "")
    .replaceAll("{shift}", shift.name)
    .replaceAll("{start}", shift.startTime)
    .replaceAll("{end}", shift.endTime)
    .replaceAll("{type}", typeLabel);
}

export function reminderKey(workDate, shiftId, type) {
  return `${workDate}|${shiftId}|${type}`;
}
