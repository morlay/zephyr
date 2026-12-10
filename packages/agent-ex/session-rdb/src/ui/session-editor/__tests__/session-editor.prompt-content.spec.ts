// 判据：重放那一支唯一的内容映射 —— 内容块 → wire 的 `prompt` 内容。
//
// 为什么单测：这三条分支（text 映射、附件、未知块）在 e2e 里很难都覆盖，而它们的失败方式都是「少一块 / 多一块」，
// 界面上看不出来。**截断与重放本身**不在这里判（宿主侧的就地截断见端点用例，浏览器半的编排见 store 用例）。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { toPromptParts } from "../session-editor.prompt-content.ts";

describe("toPromptParts", () => {
  test("text 原样映射", () => {
    expect(toPromptParts([{ type: "text", text: "hi" }])).toEqual([{ type: "text", text: "hi" }]);
  });

  // 这两个用例的**存在理由**是「大声」而不是「过滤」：静默丢掉会让重放的那一轮少一张图 / 少一个文件，
  // 而用户看不出来；抛出来那条错直接指向该看的地方（附件重放不了 / 上游违约）。
  test("附件（image / file）重放不了：抛，而不是悄悄丢掉", () => {
    // 入参只按 `type` 分派（见 `ReplayableContentBlock`）：所以这三条用例给的就是「块类型」，
    // 不需要（也不该）把半份形状断言成一个完整的内容块。
    expect(() => toPromptParts([{ type: "image" }])).toThrow(/附件重放不了/);
    expect(() => toPromptParts([{ type: "file" }])).toThrow(/附件重放不了/);
  });

  test("用户消息里出现非用户块（上游违约）同样抛", () => {
    expect(() => toPromptParts([{ type: "tool-call" }])).toThrow(/不可提交的内容块：tool-call/);
  });
});
