const WEEKDAY_LABELS = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const TYPE_LABEL = { clock_in: "上班打卡", clock_out: "下班打卡", test: "试发" };
const STATUS_LABEL = { upcoming: "未开始", ongoing: "进行中", ended: "已结束" };

const state = {
  tab: "today",
  data: null,
};

const view = document.getElementById("view");
const modal = document.getElementById("modal");

document.querySelectorAll(".tabbar button").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.tab = btn.dataset.tab;
    document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("active", b === btn));
    render();
  });
});

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function toast(text) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function shiftById(id) {
  return state.data.shifts.find((s) => s.id === id);
}

function renderHeader() {
  const now = state.data?.now;
  document.getElementById("now-label").textContent = now
    ? `${now.ymd} ${now.weekdayLabel} ${now.hm} · ${now.timezone}`
    : "加载中";
  const pill = document.getElementById("enabled-pill");
  const on = Boolean(state.data?.settings?.enabled);
  pill.textContent = on ? "提醒已开启" : "提醒已关闭";
  pill.classList.toggle("off", !on);
}

function nextReminderText() {
  const item = state.data.upcoming[0];
  if (!item) return "最近没有待发送的提醒。请先在「排班」里安排班次。";
  return `下一条：${item.fireStamp.replace("T", " ")} ${item.shift.name} ${TYPE_LABEL[item.type]}`;
}

function renderToday() {
  const rows = state.data.today;
  const upcoming = state.data.upcoming
    .map(
      (item) => `
      <div class="row">
        <div>
          <strong>${escapeHtml(item.shift.name)}</strong>
          <div class="muted">${TYPE_LABEL[item.type]} · ${escapeHtml(item.shift.startTime)}–${escapeHtml(item.shift.endTime)}</div>
        </div>
        <span class="muted">${escapeHtml(item.fireStamp.slice(11))} ${escapeHtml(item.fireDate.slice(5))}</span>
      </div>`,
    )
    .join("");

  view.innerHTML = `
    <div class="banner">${escapeHtml(nextReminderText())}</div>
    ${
      rows.length
        ? rows
            .map(
              ({ shift, status, clockIn, clockOut }) => `
        <article class="card shift-card">
          <div class="rail" style="background:${escapeHtml(shift.color)}"></div>
          <div>
            <div class="meta-row">
              <h2>${escapeHtml(shift.name)}</h2>
              <span class="status ${status}">${STATUS_LABEL[status]}</span>
            </div>
            <p class="muted">${escapeHtml(shift.startTime)} – ${escapeHtml(shift.endTime)}</p>
            <p class="hint">上班提醒 ${escapeHtml(clockIn.fireStamp.replace("T", " "))}<br/>下班提醒 ${escapeHtml(clockOut.fireStamp.replace("T", " "))}</p>
          </div>
        </article>`,
            )
            .join("")
        : `<div class="card empty">今天没有排班。<br/>去「排班」里勾选今天的班次。</div>`
    }
    <section class="card">
      <h3>接下来</h3>
      <div class="list">${upcoming || '<p class="muted">暂无</p>'}</div>
    </section>
  `;
}

function renderSchedule() {
  const days = [1, 2, 3, 4, 5, 6, 7]
    .map((day) => {
      const ids = state.data.weeklySchedule[day] || [];
      const chips = ids
        .map((id) => {
          const shift = shiftById(id);
          if (!shift) return "";
          return `<span class="chip color" style="background:${escapeHtml(shift.color)}">${escapeHtml(shift.name)} ${escapeHtml(shift.startTime)}–${escapeHtml(shift.endTime)}</span>`;
        })
        .join("");
      return `
        <button type="button" class="day" data-day="${day}">
          <div class="meta-row">
            <strong>${WEEKDAY_LABELS[day]}</strong>
            <span class="muted">${ids.length ? `${ids.length} 个班次` : "休息"}</span>
          </div>
          <div class="chip-row">${chips || '<span class="muted">未安排</span>'}</div>
        </button>`;
    })
    .join("");

  view.innerHTML = `
    <section class="card">
      <h3>每周循环排班</h3>
      <p class="hint">点某一天，勾选要上班的班次。到点会按这些班次在企业微信群 @所有人 提醒打卡。</p>
      ${days}
    </section>
  `;
  view.querySelectorAll("[data-day]").forEach((el) => {
    el.addEventListener("click", () => openDayEditor(Number(el.dataset.day)));
  });
}

function openDayEditor(day) {
  const selected = new Set(state.data.weeklySchedule[day] || []);
  modal.classList.remove("hidden");
  modal.innerHTML = `
    <div class="sheet">
      <h3>安排${WEEKDAY_LABELS[day]}</h3>
      ${state.data.shifts
        .map(
          (shift) => `
        <label class="check">
          <input type="checkbox" value="${escapeHtml(shift.id)}" ${selected.has(shift.id) ? "checked" : ""} />
          <span>${escapeHtml(shift.name)} ${escapeHtml(shift.startTime)}–${escapeHtml(shift.endTime)}</span>
        </label>`,
        )
        .join("")}
      <div class="actions">
        <button type="button" class="ghost" id="cancel-day">取消</button>
        <button type="button" class="primary" id="save-day">保存</button>
      </div>
    </div>`;
  modal.querySelector("#cancel-day").onclick = closeModal;
  modal.onclick = (event) => {
    if (event.target === modal) closeModal();
  };
  modal.querySelector("#save-day").onclick = async () => {
    const ids = [...modal.querySelectorAll("input:checked")].map((i) => i.value);
    const weeklySchedule = { ...state.data.weeklySchedule, [day]: ids };
    await save({ weeklySchedule });
    closeModal();
    toast(`${WEEKDAY_LABELS[day]}已更新`);
  };
}

function closeModal() {
  modal.classList.add("hidden");
  modal.innerHTML = "";
}

function renderShifts() {
  view.innerHTML = `
    <div class="list">
      ${state.data.shifts
        .map(
          (shift) => `
        <article class="card">
          <div class="meta-row">
            <h3>${escapeHtml(shift.name)}</h3>
            <span class="chip color" style="background:${escapeHtml(shift.color)}">${escapeHtml(shift.startTime)}–${escapeHtml(shift.endTime)}</span>
          </div>
          <p class="muted">${shift.enabled === false ? "已停用" : "启用中"}</p>
          <div class="actions">
            <button class="ghost" data-edit="${escapeHtml(shift.id)}">编辑</button>
            <button class="danger" data-del="${escapeHtml(shift.id)}">删除</button>
          </div>
        </article>`,
        )
        .join("")}
    </div>
    <button class="primary" id="add-shift">新增班次</button>
  `;
  view.querySelector("#add-shift").onclick = () => openShiftEditor();
  view.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.onclick = () => openShiftEditor(shiftById(btn.dataset.edit));
  });
  view.querySelectorAll("[data-del]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("删除这个班次？相关排班也会去掉。")) return;
      const shifts = state.data.shifts.filter((s) => s.id !== btn.dataset.del);
      const weeklySchedule = {};
      for (const [day, ids] of Object.entries(state.data.weeklySchedule)) {
        weeklySchedule[day] = ids.filter((id) => id !== btn.dataset.del);
      }
      await save({ shifts, weeklySchedule });
      toast("已删除");
    };
  });
}

function openShiftEditor(shift) {
  const value = shift || {
    id: "",
    name: "",
    startTime: "09:00",
    endTime: "18:00",
    color: "#12805c",
    enabled: true,
  };
  modal.classList.remove("hidden");
  modal.innerHTML = `
    <form class="sheet" id="shift-form">
      <h3>${shift ? "编辑班次" : "新增班次"}</h3>
      <label class="field">名称<input name="name" required value="${escapeHtml(value.name)}" placeholder="如 早班" /></label>
      <label class="field">上班时间<input name="startTime" type="time" required value="${escapeHtml(value.startTime)}" /></label>
      <label class="field">下班时间<input name="endTime" type="time" required value="${escapeHtml(value.endTime)}" /></label>
      <p class="hint">若下班时间早于或等于上班时间，按跨夜班处理（例如 22:00–06:00）。</p>
      <label class="field">颜色<input name="color" type="color" value="${escapeHtml(value.color)}" /></label>
      <div class="actions">
        <button type="button" class="ghost" id="cancel-shift">取消</button>
        <button type="submit" class="primary">保存</button>
      </div>
    </form>`;
  modal.querySelector("#cancel-shift").onclick = closeModal;
  modal.onclick = (event) => {
    if (event.target === modal) closeModal();
  };
  modal.querySelector("#shift-form").onsubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    const next = {
      id: value.id || `shift-${crypto.randomUUID().slice(0, 8)}`,
      name: String(form.get("name")).trim(),
      startTime: String(form.get("startTime")),
      endTime: String(form.get("endTime")),
      color: String(form.get("color")),
      enabled: true,
    };
    const shifts = shift
      ? state.data.shifts.map((s) => (s.id === shift.id ? next : s))
      : [...state.data.shifts, next];
    await save({ shifts });
    closeModal();
    toast("班次已保存");
  };
}

function renderSettings() {
  const s = state.data.settings;
  const logs = state.data.logs
    .map(
      (log) => `
      <div class="log">
        <div class="meta-row">
          <strong>${escapeHtml(log.shiftName || TYPE_LABEL[log.type] || log.type)}</strong>
          <span class="${log.status === "sent" ? "ok" : "bad"}">${escapeHtml(log.status)}</span>
        </div>
        <div class="muted">${escapeHtml((log.sentAt || "").replace("T", " ").slice(0, 19))}</div>
        <div>${escapeHtml(log.message)}</div>
        ${log.error ? `<div class="bad">${escapeHtml(log.error)}</div>` : ""}
      </div>`,
    )
    .join("");

  view.innerHTML = `
    <section class="card">
      <div class="toggle">
        <div>
          <strong>启用自动提醒</strong>
          <div class="hint">服务需保持运行，每分钟检查一次排班</div>
        </div>
        <button type="button" class="switch ${s.enabled ? "on" : ""}" id="toggle-enabled" aria-label="启用自动提醒"><i></i></button>
      </div>
      <div class="toggle">
        <div>
          <strong>@所有人</strong>
          <div class="hint">企业微信 mentioned_list 使用 @all</div>
        </div>
        <button type="button" class="switch ${s.mentionAll ? "on" : ""}" id="toggle-all"><i></i></button>
      </div>
    </section>
    <section class="card help">
      <h3>接入企业微信群</h3>
      <p class="hint">个人微信群没有官方接口可以 @所有人。请把同事拉进企业微信群，添加群机器人。</p>
      <ol>
        <li>在企业微信打开目标群聊</li>
        <li>群设置 → 群机器人 → 添加机器人</li>
        <li>复制 Webhook 地址，粘贴到下方</li>
        <li>点「试发一条」确认群里收到 @所有人</li>
      </ol>
      <label class="field">Webhook 地址
        <input id="webhook" type="url" placeholder="${s.webhookConfigured ? escapeHtml(s.webhookUrl) : "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."}" value="" />
      </label>
      <p class="muted">${s.webhookConfigured ? "已保存，留空则保持原地址不变。" : "尚未配置。"}</p>
    </section>
    <section class="card">
      <label class="field">上班提前分钟<input id="lead-in" type="number" min="0" max="720" value="${escapeHtml(s.clockInLeadMinutes)}" /></label>
      <label class="field">下班提前分钟<input id="lead-out" type="number" min="0" max="720" value="${escapeHtml(s.clockOutLeadMinutes)}" /></label>
      <label class="field">上班文案<textarea id="tpl-in">${escapeHtml(s.clockInTemplate)}</textarea></label>
      <label class="field">下班文案<textarea id="tpl-out">${escapeHtml(s.clockOutTemplate)}</textarea></label>
      <p class="hint">可用变量：{shift} {start} {end} {type}</p>
      <div class="actions">
        <button class="ghost" id="save-settings">保存设置</button>
        <button class="primary" id="test-send">试发一条</button>
      </div>
    </section>
    <section class="card">
      <div class="meta-row">
        <h3>发送记录</h3>
        <button class="ghost" id="clear-logs">清空</button>
      </div>
      ${logs || '<p class="muted">暂无记录</p>'}
    </section>
  `;

  view.querySelector("#toggle-enabled").onclick = async () => {
    await save({ settings: { enabled: !s.enabled } });
    toast(s.enabled ? "已关闭提醒" : "已开启提醒");
  };
  view.querySelector("#toggle-all").onclick = async () => {
    await save({ settings: { mentionAll: !s.mentionAll } });
  };
  view.querySelector("#save-settings").onclick = async () => {
    const webhookUrl = document.getElementById("webhook").value.trim();
    await save({
      settings: {
        webhookUrl,
        clockInLeadMinutes: Number(document.getElementById("lead-in").value),
        clockOutLeadMinutes: Number(document.getElementById("lead-out").value),
        clockInTemplate: document.getElementById("tpl-in").value,
        clockOutTemplate: document.getElementById("tpl-out").value,
      },
    });
    toast("设置已保存");
  };
  view.querySelector("#test-send").onclick = async () => {
    try {
      const result = await api("/api/test-send", { method: "POST", body: "{}" });
      toast(result.result.ok ? "已发送到群" : result.result.error || "发送失败");
      await load();
    } catch (err) {
      toast(err.message);
    }
  };
  view.querySelector("#clear-logs").onclick = async () => {
    state.data = await api("/api/logs", { method: "DELETE" });
    render();
  };
}

async function save(body) {
  state.data = await api("/api/state", { method: "PUT", body: JSON.stringify(body) });
  render();
}

function render() {
  if (!state.data) {
    view.innerHTML = `<div class="card empty">正在加载…</div>`;
    return;
  }
  renderHeader();
  if (state.tab === "today") renderToday();
  else if (state.tab === "schedule") renderSchedule();
  else if (state.tab === "shifts") renderShifts();
  else renderSettings();
}

async function load() {
  state.data = await api("/api/state");
  render();
}

load().catch((err) => {
  view.innerHTML = `<div class="card empty">加载失败：${escapeHtml(err.message)}<br/>请确认已运行 npm start</div>`;
});
