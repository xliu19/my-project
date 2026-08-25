import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildWecomTextPayload,
  isLikelyWebhookUrl,
  maskWebhook,
  resolveWebhookUpdate,
  sendWecomText,
} from "../server/wecom.js";

describe("wecom payload", () => {
  it("mentions @all in text messages", () => {
    const payload = buildWecomTextPayload("请打卡", { mentionAll: true });
    assert.equal(payload.msgtype, "text");
    assert.equal(payload.text.content, "请打卡");
    assert.deepEqual(payload.text.mentioned_list, ["@all"]);
  });

  it("can omit @all", () => {
    const payload = buildWecomTextPayload("请打卡", { mentionAll: false });
    assert.deepEqual(payload.text.mentioned_list, []);
  });

  it("validates webhook urls", () => {
    assert.equal(isLikelyWebhookUrl("https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=abc"), true);
    assert.equal(isLikelyWebhookUrl("not-a-url"), false);
    assert.equal(isLikelyWebhookUrl(""), false);
  });

  it("masks secrets and ignores masked posts", () => {
    const url = "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=secret-value";
    const masked = maskWebhook(url);
    assert.equal(masked.includes("secret-value"), false);
    assert.equal(resolveWebhookUpdate(masked, url), url);
    assert.equal(resolveWebhookUpdate("", url), url);
    assert.equal(resolveWebhookUpdate("-", url), "");
    assert.equal(resolveWebhookUpdate("https://example.com/new", url), "https://example.com/new");
  });

  it("posts JSON and reads errcode", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        json: async () => ({ errcode: 0, errmsg: "ok" }),
      };
    };
    const result = await sendWecomText("https://example.com/hook", "hello", { fetchImpl });
    assert.equal(result.ok, true);
    const body = JSON.parse(calls[0].init.body);
    assert.deepEqual(body.text.mentioned_list, ["@all"]);
  });

  it("surfaces wecom errcode", async () => {
    const fetchImpl = async () => ({
      ok: true,
      json: async () => ({ errcode: 93000, errmsg: "invalid webhook url" }),
    });
    const result = await sendWecomText("https://example.com/hook", "hello", { fetchImpl });
    assert.equal(result.ok, false);
    assert.match(result.error, /invalid webhook url/);
  });
});
