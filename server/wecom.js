/**
 * 企业微信群机器人 Webhook。
 * 个人微信群没有官方群发/@所有人接口，必须使用企业微信群机器人。
 * @see https://developer.work.weixin.qq.com/document/path/91770
 */

export function buildWecomTextPayload(content, { mentionAll = true } = {}) {
  return {
    msgtype: "text",
    text: {
      content,
      mentioned_list: mentionAll ? ["@all"] : [],
    },
  };
}

export function isLikelyWebhookUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export async function sendWecomText(webhookUrl, content, { mentionAll = true, fetchImpl = fetch } = {}) {
  if (!webhookUrl) {
    return { ok: false, skipped: true, error: "未配置群机器人 Webhook" };
  }
  if (!isLikelyWebhookUrl(webhookUrl)) {
    return { ok: false, skipped: true, error: "Webhook 地址无效" };
  }

  const payload = buildWecomTextPayload(content, { mentionAll });
  try {
    const res = await fetchImpl(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    let json = {};
    try {
      json = await res.json();
    } catch {
      json = {};
    }
    if (!res.ok || (typeof json.errcode === "number" && json.errcode !== 0)) {
      return {
        ok: false,
        error: json.errmsg || json.error || `HTTP ${res.status}`,
        errcode: json.errcode,
      };
    }
    return { ok: true, errcode: json.errcode ?? 0 };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
}

export function maskWebhook(url) {
  if (!url) return "";
  if (url.length < 24) return "********";
  return `${url.slice(0, 28)}...${url.slice(-6)}`;
}

export function resolveWebhookUpdate(incoming, current) {
  if (typeof incoming !== "string") return current;
  const value = incoming.trim();
  if (!value || value.includes("...")) return current;
  if (value === "-") return "";
  return value;
}
