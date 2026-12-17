// PTC 生效时的 `tools:sdk`：常量骨架（工具集变化后重新装配正文相同），按需组的 `tool:*` section 不进 system。
import { describe, expect, test } from "@morlay/session-mode/testing";
import { PTC_SDK_SKELETON, ptcSections } from "@morlay/session-mode";

const SECTIONS = [
  { name: "tools:ptc-only", text: "run_code 是唯一能直接调的工具" },
  { name: "tools:sdk", text: "interface ToolArgsMap { read: ... }" },
  { name: "tool:read", text: "上游对 read 的说明" },
  { name: "tool:subagent", text: "上游对子代理族的说明" },
  { name: "deployment:persona-prefix", text: "你是一个助手" },
];

describe("tools:sdk 是常量骨架", () => {
  test("工具集变了，重新装配出来的正文逐字节相同", () => {
    const first = ptcSections(SECTIONS, [
      { name: "read", guidance: { section: "tool:read" } },
    ]);
    const second = ptcSections(SECTIONS, [
      { name: "read", guidance: { section: "tool:read" } },
      { name: "subagent", guidance: { section: "tool:subagent" } },
      { name: "send_message", guidance: { section: "tool:subagent" } },
    ]);
    const sdkOf = (sections: readonly { name: string; text: string }[]) =>
      sections.find((section) => section.name === "tools:sdk")?.text;
    expect(sdkOf(first)).toBe(PTC_SDK_SKELETON);
    expect(sdkOf(second)).toBe(sdkOf(first));
    expect(sdkOf(first)).toContain("describe_tool(args: { group?: string })");
    expect(sdkOf(first)).not.toContain("ToolArgsMap");
    expect(sdkOf(first)).not.toContain("read(args");
  });

  test("共享 section 的按需组不进 system；单工具组与别的 section 留下", () => {
    const result = ptcSections(SECTIONS, [
      { name: "read", guidance: { section: "tool:read" } },
      { name: "subagent", guidance: { section: "tool:subagent" } },
      { name: "send_message", guidance: { section: "tool:subagent" } },
    ]);
    const names = result.map((section) => section.name);
    expect(names).toContain("tool:read");
    expect(names).toContain("deployment:persona-prefix");
    expect(names).not.toContain("tool:subagent");
  });
});
