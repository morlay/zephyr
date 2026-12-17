// 名单里的组引用与受保护工具：纯函数层面的判据（分组推导在 `tool-surfaces.spec.ts`）。
import { describe, expect, test } from "@morlay/session-mode/testing";
import { deniedByList, isProtectedTool } from "@morlay/session-mode";

describe("名单里的组引用", () => {
  test("写组引用等于命中组内每一个工具", () => {
    expect(deniedByList(["mcp:agent-browser"], "mcp__agent-browser__open", "mcp:agent-browser")).toBe(
      true,
    );
    expect(deniedByList(["mcp:agent-browser"], "mcp__agent-desktop__snapshot", "mcp:agent-desktop")).toBe(
      false,
    );
    expect(deniedByList(["group:subagent"], "send_message", "subagent")).toBe(true);
    expect(deniedByList(["group:subagent"], "read", "read")).toBe(false);
  });

  test("写具体工具名只命中它自己", () => {
    expect(deniedByList(["mcp__agent-browser__open"], "mcp__agent-browser__open")).toBe(true);
    expect(deniedByList(["mcp__agent-browser__open"], "mcp__agent-browser__click")).toBe(false);
  });

  test("没有组 key 时只按具体工具名判", () => {
    expect(deniedByList(["group:read"], "read")).toBe(false);
    expect(deniedByList(["read"], "read")).toBe(true);
  });
});

describe("受保护工具", () => {
  test("run_code 与 describe_tool 不可被开关收窄", () => {
    expect(isProtectedTool("run_code")).toBe(true);
    expect(isProtectedTool("describe_tool")).toBe(true);
    expect(isProtectedTool("read")).toBe(false);
  });
});
