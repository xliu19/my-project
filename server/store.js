import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_CLOCK_IN_TEMPLATE,
  DEFAULT_CLOCK_OUT_TEMPLATE,
} from "./templates.js";
import { DEFAULT_TZ } from "./time.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = join(root, "data");
export const STORE_PATH = join(DATA_DIR, "store.json");

export function defaultState() {
  return {
    version: 1,
    shifts: [
      { id: "shift-morning", name: "早班", startTime: "08:00", endTime: "16:00", color: "#12805c", enabled: true },
      { id: "shift-mid", name: "中班", startTime: "16:00", endTime: "00:00", color: "#c2410c", enabled: true },
      { id: "shift-night", name: "晚班", startTime: "00:00", endTime: "08:00", color: "#1d4ed8", enabled: true },
    ],
    weeklySchedule: {
      1: ["shift-morning"],
      2: ["shift-morning"],
      3: ["shift-morning"],
      4: ["shift-morning"],
      5: ["shift-morning"],
      6: ["shift-mid"],
      7: ["shift-night"],
    },
    settings: {
      enabled: true,
      timezone: DEFAULT_TZ,
      webhookUrl: process.env.WECOM_WEBHOOK_URL || "",
      mentionAll: true,
      clockInLeadMinutes: 5,
      clockOutLeadMinutes: 5,
      clockInTemplate: DEFAULT_CLOCK_IN_TEMPLATE,
      clockOutTemplate: DEFAULT_CLOCK_OUT_TEMPLATE,
    },
    logs: [],
    sentKeys: {},
  };
}

function mergeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  return {
    ...base,
    ...raw,
    shifts: Array.isArray(raw.shifts) ? raw.shifts : base.shifts,
    weeklySchedule: { ...base.weeklySchedule, ...(raw.weeklySchedule || {}) },
    settings: { ...base.settings, ...(raw.settings || {}) },
    logs: Array.isArray(raw.logs) ? raw.logs : [],
    sentKeys: raw.sentKeys && typeof raw.sentKeys === "object" ? raw.sentKeys : {},
  };
}

export function createMemoryStore(initial = defaultState()) {
  let state = mergeState(structuredClone(initial));
  let queue = Promise.resolve();
  return {
    async read() {
      return structuredClone(state);
    },
    async update(mutator) {
      const run = queue.then(async () => {
        await mutator(state);
        return structuredClone(state);
      });
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
}

export function createFileStore(filePath = STORE_PATH) {
  let loaded = false;
  let state = defaultState();
  let queue = Promise.resolve();

  async function load() {
    if (loaded) return;
    try {
      const raw = JSON.parse(await readFile(filePath, "utf8"));
      state = mergeState(raw);
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
      state = defaultState();
      await persist();
    }
    loaded = true;
  }

  async function persist() {
    await mkdir(dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(state, null, 2), "utf8");
    await rename(tmp, filePath);
  }

  return {
    async read() {
      await load();
      return structuredClone(state);
    },
    async update(mutator) {
      const run = queue.then(async () => {
        await load();
        await mutator(state);
        await persist();
        return structuredClone(state);
      });
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
}
