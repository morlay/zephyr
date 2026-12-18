// PTC SDK 文本：`tools:sdk` 是常量骨架（字节不随工具集变）；按需组的 `tool:*` section 不进 system。
import { describe, expect, test } from "@morlay/session-mode/testing";
import { PTC_SDK_SKELETON, ptcSections } from "@morlay/session-mode";

describe("system 骨架", () => {
  test("只声明 describe_tool，没有组名联合与具体工具", () => {
    expect(PTC_SDK_SKELETON).toContain("declare global {");
    expect(PTC_SDK_SKELETON).toContain("```ts");
    expect(PTC_SDK_SKELETON).toContain(
      "describe_tool(args: { group?: string }): Promise<{ text?: string }>",
    );
    expect(PTC_SDK_SKELETON).not.toContain('group?: "');
    expect(PTC_SDK_SKELETON).not.toContain("JsonValue");
    expect(PTC_SDK_SKELETON).not.toContain("function read");
  });

  test("tools 的类型是可合并的接口，索引访问才是唯一能表达非常规名字的形态", () => {
    expect(PTC_SDK_SKELETON).toContain("  interface ToolsSdk {");
    expect(PTC_SDK_SKELETON).toContain("  const tools: ToolsSdk");
    expect(PTC_SDK_SKELETON).not.toContain("namespace tools");
  });
});

describe("ptcSections", () => {
  const SECTIONS = [
    { name: "tools:ptc-only", text: "x" },
    { name: "tools:sdk", text: "interface ToolArgsMap {}" },
    { name: "tool:read", text: "READ_GUIDE" },
    { name: "tool:subagent", text: "SUBAGENT_GUIDE" },
    { name: "deployment:persona-prefix", text: "你是一个助手" },
  ];
  const DEFINITIONS = [
    { name: "read", guidance: { section: "tool:read" } },
    { name: "subagent", guidance: { section: "tool:subagent" } },
    { name: "send_message", guidance: { section: "tool:subagent" } },
  ];

  test("PTC 下换成常量骨架，不带上游那份全量 ToolArgsMap", () => {
    const result = ptcSections(SECTIONS, DEFINITIONS);
    const sdk = result.find((section) => section.name === "tools:sdk");
    expect(sdk?.text).toBe(PTC_SDK_SKELETON);
    expect(sdk?.text).not.toContain("ToolArgsMap");
  });

  test("按需组的 tool:* section 不进 system，常驻组与别的 section 照旧", () => {
    const result = ptcSections(SECTIONS, DEFINITIONS);
    const names = result.map((section) => section.name);
    expect(names).not.toContain("tool:subagent");
    expect(names).toContain("tool:read");
    expect(names).toContain("deployment:persona-prefix");
  });

  test("不认识的 section 一律原样留着", () => {
    const result = ptcSections([{ name: "harness:identity", text: "x" }], []);
    expect(result).toEqual([{ name: "harness:identity", text: "x" }]);
  });
});
