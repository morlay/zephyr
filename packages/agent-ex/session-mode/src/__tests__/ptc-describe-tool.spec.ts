// `describe_tool` 的工具体：描述留空（正文随结果返回），不带 group 给按需组清单，带 group 给该组 d.ts 与上游原文。
// 真实装配下的放行（`onDescribe` → 收窄重装）由 `scope.spec.ts` 覆盖。
import { describe, expect, test } from "@morlay/session-mode/testing";
import { describeToolDefinition, describeTools, type DescribeEntry } from "@morlay/session-mode";

const ENTRIES: readonly DescribeEntry[] = [
  { name: "read", description: "读文件", guidance: { section: "tool:fs" } },
  { name: "write", description: "写文件", guidance: { section: "tool:fs" } },
  { name: "send_message", description: "发消息", guidance: { section: "tool:subagent" } },
  { name: "delegate", description: "子代理", guidance: { section: "tool:subagent" } },
];

describe("describe_tool 的契约", () => {
  test("描述留空：正文随 describe 结果返回", () => {
    const definition = describeToolDefinition({
      entries: () => ENTRIES,
      sectionOf: () => undefined,
    });
    expect(definition.name).toBe("describe_tool");
    expect(definition.description).toBe("");
    expect(Object.keys(definition.parameters)).toEqual(["group"]);
    // 输出 schema 声明 `{ text: string }`。
    expect(JSON.stringify(definition.output.schema)).toContain('"text"');
  });

  test("不带 group 给按需组清单（与签名块同源）", () => {
    expect(describeTools(ENTRIES)).toBe(["- `fs` — 读文件", "- `subagent` — 子代理"].join("\n"));
  });

  test("带 group 给该组声明与上游 section 原文", () => {
    const text = describeTools(ENTRIES, "fs", (name) =>
      name === "read" ? "上游对 read 的说明" : undefined,
    );
    expect(text).toContain("read(args:");
    expect(text).toContain("write(args:");
    expect(text).toContain("上游对 read 的说明");
    expect(text).not.toContain("send_message");
  });

  test("未知 group 给空串（不是抛错）", () => {
    expect(describeTools(ENTRIES, "nope")).toBe("");
  });
});
