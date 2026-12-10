// 整理阶段的文案映射：宿主报什么阶段，页面就渲染什么（阶段码 → 字典键 → 一句话）。
//
// 判据来自 `.agents/designs/20261209-失败面、并发与维护.md` 的「整理是异步作业」：
// 页面轮询到 stage 就显示「正在整理：X · 已用 Ns」。这条映射是页面唯一的一处（`organize-stage.ts`），
// 所以它在 node 侧直接测（页面模块带 React 与 css，跑不起来）。
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { en, zh } from "../locales.ts";
import type { ConversationManagerTranslate } from "../locales.ts";
import { organizeStageText } from "../organize-stage.ts";

// 翻译座：按真字典取值，占位符按参数替换（与页面拿到的那一份同形）。
function translateOf(dictionary: typeof zh): ConversationManagerTranslate {
  return (key, args) => {
    const template: string = dictionary[key] ?? key;
    return args === undefined
      ? template
      : template.replace(/\{(\w+)\}/g, (_match: string, name: string) => String(args[name]));
  };
}

const t = translateOf(zh);
const tEn = translateOf(en);

function statusOf(stage: string, elapsedMs: number) {
  return { jobId: "job-1", stage, elapsedMs, done: false } as const;
}

describe("整理阶段文案", () => {
  test("每个阶段都有自己的文案，并带上已用秒数", () => {
    expect(organizeStageText(t, statusOf("migrations", 1200))).toBe("正在整理：迁移 · 已用 1s");
    expect(organizeStageText(t, statusOf("events", 0))).toBe("正在整理：孤儿事件 · 已用 0s");
    expect(organizeStageText(t, statusOf("attachments", 60000))).toBe(
      "正在整理：孤儿附件 · 已用 60s",
    );
    expect(organizeStageText(t, statusOf("stats", 61000))).toBe("正在整理：统计 · 已用 61s");
    // VACUUM 的文案要写出「数分钟」的预期（用户「以为卡死」就是这一阶段）。
    expect(organizeStageText(t, statusOf("vacuum", 2000))).toBe(
      "正在整理：VACUUM（预计数分钟） · 已用 2s",
    );
    // 没回报过阶段：退回笼统的「整理中…」。
    expect(organizeStageText(t, undefined)).toBe("整理中…");
  });

  test("英文文案同一份映射（不把中文写死在页面里）", () => {
    expect(organizeStageText(tEn, statusOf("vacuum", 3000))).toBe(
      "Organizing: VACUUM (minutes) · 3s elapsed",
    );
  });
});