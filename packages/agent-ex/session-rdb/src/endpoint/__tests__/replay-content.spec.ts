// 判据：重放那一支唯一的内容映射 —— 内容块 → wire 的 `prompt` 内容。
//
// 为什么单测：这三条分支（text 映射、附件、未知块）在 e2e 里很难都覆盖，而它们的失败方式都是「少一块 / 多一块」，
// 界面上看不出来。**截断与重放本身**不在这里判（宿主侧的就地截断见端点用例，浏览器半的编排见 store 用例）。
//
// 为什么住在端点面：宿主在**截断之前**跑同一份判据（投不回 wire 就拒绝，一行日志都不动），见 `session-edit.endpoint.ts`。
import { SessionStoreError } from "@morlay/session-rdb/endpoint";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { attachmentCountOf, toPromptParts } from "../replay-content.ts";

describe("toPromptParts", () => {
  test("text 原样映射", () => {
    expect(toPromptParts([{ type: "text", text: "hi" }])).toEqual([{ type: "text", text: "hi" }]);
  });

  // 这两个用例的**存在理由**是「大声」而不是「过滤」：静默丢掉会让重放的那一轮少一张图 / 少一个文件，
  // 而用户看不出来；抛出来那条错直接指向该看的地方（附件重放不了 / 上游违约）。
  test("附件（image / file）重放不了：抛，而不是悄悄丢掉", () => {
    // 入参只按 `type` 分派（见 `ReplayableContentBlock`）：所以这条用例给的就是「块类型」，
    // 不需要（也不该）把半份形状断言成一个完整的内容块。
    for (const type of ["image", "file"]) {
      expect(() => toPromptParts([{ type }])).toThrow(/附件重放不了/);
    }
  });

  // 码是稳定面：宿主把同一条判据放在截断之前，wire 上回来的就是它——文案会变，码不变。
  test("重放不了的块带域码 SESSION_EDITOR_UNREPLAYABLE", () => {
    for (const content of [[{ type: "image" }], [{ type: "tool-call" }], [null]]) {
      try {
        toPromptParts(content);
        throw new Error("应当抛");
      } catch (error: unknown) {
        expect(error instanceof SessionStoreError ? error.code : "不是域码").toBe(
          "SESSION_EDITOR_UNREPLAYABLE",
        );
      }
    }
  });

  test("用户消息里出现非用户块（上游违约）同样抛", () => {
    expect(() => toPromptParts([{ type: "tool-call" }])).toThrow(/不可提交的内容块：tool-call/);
  });
});

describe("attachmentCountOf", () => {
  test("只数附件块：文本与未知块不算", () => {
    expect(attachmentCountOf([{ type: "text", text: "hi" }])).toBe(0);
    expect(
      attachmentCountOf([{ type: "image" }, { type: "text", text: "hi" }, { type: "file" }]),
    ).toBe(2);
    // 不是对象的值不算（日志形状坏了不该让「有一条附件」变成「没有附件」的静默分支）。
    expect(attachmentCountOf([null, "x", 3])).toBe(0);
  });
});
