import express from "express";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getUpcomingReminders, tick, todayShifts } from "./scheduler.js";
import { createFileStore } from "./store.js";
import { maskWebhook, resolveWebhookUpdate, sendWecomText } from "./wecom.js";
import { WEEKDAY_LABELS, zonedParts } from "./time.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 3000);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";

export function defaultSender() {
  if (process.env.WECOM_SEND === "0") {
    return async () => ({ ok: true, skipped: true, error: "发送已禁用（WECOM_SEND=0）" });
  }
  return sendWecomText;
}

function publicState(state, now = new Date()) {
  const parts = zonedParts(now, state.settings.timezone);
  return {
    now: {
      ymd: parts.ymd,
      hm: parts.hm,
      isoWeekday: parts.isoWeekday,
      weekdayLabel: WEEKDAY_LABELS[parts.isoWeekday],
      timezone: state.settings.timezone,
    },
    shifts: state.shifts,
    weeklySchedule: state.weeklySchedule,
    settings: {
      ...state.settings,
      webhookUrl: maskWebhook(state.settings.webhookUrl),
      webhookConfigured: Boolean(state.settings.webhookUrl),
    },
    today: todayShifts(now, state),
    upcoming: getUpcomingReminders(now, state, { limit: 16 }),
    logs: state.logs.slice(0, 50),
  };
}

function requireAdmin(req, res, next) {
  if (!ADMIN_TOKEN) return next();
  const token = req.get("x-admin-token") || req.query.token;
  if (token !== ADMIN_TOKEN) {
    return res.status(401).json({ error: "需要管理员令牌" });
  }
  return next();
}

export function createApp({ store = createFileStore(), send = defaultSender() } = {}) {
  const app = express();
  app.locals.store = store;
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Admin-Token");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    if (req.method === "OPTIONS") return res.sendStatus(204);
    return next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.use(express.static(join(root, "public")));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/state", async (_req, res) => {
    const state = await store.read();
    res.json(publicState(state));
  });

  app.put("/api/state", requireAdmin, async (req, res) => {
    try {
      const state = await store.update((current) => {
        if (Array.isArray(req.body.shifts)) {
          current.shifts = req.body.shifts.map(normalizeShift);
        }
        if (req.body.weeklySchedule && typeof req.body.weeklySchedule === "object") {
          current.weeklySchedule = normalizeSchedule(req.body.weeklySchedule, current.shifts);
        }
        if (req.body.settings && typeof req.body.settings === "object") {
          const next = { ...current.settings, ...req.body.settings };
          next.webhookUrl = resolveWebhookUpdate(req.body.settings.webhookUrl, current.settings.webhookUrl);
          next.enabled = Boolean(next.enabled);
          next.mentionAll = next.mentionAll !== false;
          next.clockInLeadMinutes = clampLead(next.clockInLeadMinutes);
          next.clockOutLeadMinutes = clampLead(next.clockOutLeadMinutes);
          next.clockInTemplate = String(next.clockInTemplate || current.settings.clockInTemplate);
          next.clockOutTemplate = String(next.clockOutTemplate || current.settings.clockOutTemplate);
          current.settings = next;
        }
      });
      res.json(publicState(state));
    } catch (err) {
      res.status(400).json({ error: err.message || String(err) });
    }
  });

  app.post("/api/test-send", requireAdmin, async (req, res) => {
    const state = await store.read();
    const message =
      (req.body && req.body.message) ||
      "@所有人\n【试发】排班打卡提醒已连通，这是一条测试消息。";
    const result = await send(state.settings.webhookUrl, message, {
      mentionAll: state.settings.mentionAll !== false,
    });
    const log = {
      id: `test|${Date.now()}`,
      sentAt: new Date().toISOString(),
      fireStamp: "test",
      workDate: "",
      shiftId: "",
      shiftName: "试发",
      type: "test",
      message,
      status: result.ok ? "sent" : result.skipped ? "skipped" : "failed",
      error: result.error || "",
    };
    await store.update((current) => {
      current.logs.unshift(log);
      current.logs = current.logs.slice(0, 200);
    });
    res.json({ result, log });
  });

  app.post("/api/cron", requireAdmin, async (req, res) => {
    const now = req.body?.now ? new Date(req.body.now) : new Date();
    if (Number.isNaN(now.getTime())) {
      return res.status(400).json({ error: "无效的 now 时间" });
    }
    const result = await tick(store, { now, send });
    const state = await store.read();
    res.json({ ...result, state: publicState(state, now) });
  });

  app.delete("/api/logs", requireAdmin, async (_req, res) => {
    const state = await store.update((current) => {
      current.logs = [];
    });
    res.json(publicState(state));
  });

  return app;
}

function normalizeHm(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value || "").trim());
  if (!match) throw new Error("时间需为 HH:MM");
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) throw new Error("时间需为 HH:MM");
  return `${String(hour).padStart(2, "0")}:${match[2]}`;
}

function clampLead(minutes) {
  const n = Number(minutes);
  if (!Number.isFinite(n)) return 5;
  return Math.min(720, Math.max(0, Math.round(n)));
}

function normalizeShift(shift) {
  if (!shift || typeof shift !== "object") throw new Error("班次格式无效");
  const id = String(shift.id || "").trim() || `shift-${crypto.randomUUID().slice(0, 8)}`;
  const name = String(shift.name || "").trim();
  if (!name) throw new Error("班次名称不能为空");
  const startTime = normalizeHm(shift.startTime);
  const endTime = normalizeHm(shift.endTime);
  return {
    id,
    name,
    startTime,
    endTime,
    color: String(shift.color || "#12805c"),
    enabled: shift.enabled !== false,
  };
}

function normalizeSchedule(weeklySchedule, shifts) {
  const ids = new Set(shifts.map((s) => s.id));
  const next = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  for (const day of Object.keys(next)) {
    const list = weeklySchedule[day] || weeklySchedule[Number(day)] || [];
    next[day] = [...new Set(list.map(String).filter((id) => ids.has(id)))];
  }
  return next;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const store = createFileStore();
  const send = defaultSender();
  const app = createApp({ store, send });
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`排班打卡提醒已启动 http://0.0.0.0:${PORT}`);
  });
  const runTick = () =>
    tick(store, { send }).catch((err) => {
      console.error("定时提醒失败", err);
    });
  setTimeout(runTick, 1500);
  setInterval(runTick, 20_000);
}
