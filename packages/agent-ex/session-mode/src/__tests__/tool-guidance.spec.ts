// 上游提示词与工具描述**不汉化**：工具定义的 description / parameters / guidance 与上游注册的一模一样
// （不改写描述、不剥参数里的说明性字段、不替换 `guidance.text`）。
import { ToolRegistrations, Tools } from "@morlay/dsh-agent/contract";
import { AgentLoop } from "@morlay/dsh-agent-loop/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { defineTool } from "@morlay/dsh-agent";
import { bootstrapApplication } from "@morlay/zephyr";
import { sessionModeTestProviders } from "./support/session-mode-providers.ts";
import { describe, expect, test } from "@morlay/session-mode/testing";
import { onTestFinished } from "vitest";

const READ_DESCRIPTION = "Read a UTF-8 text file and return line-numbered content.\nNEVER use sed/cat.";
const READ_GUIDANCE_TEXT = "Use the read tool — not shell commands like cat, sed, head, or tail.";

function readTool() {
  return defineTool({
    name: "read",
    description: READ_DESCRIPTION,
    guidance: { order: "TOOL_READ", text: READ_GUIDANCE_TEXT },
    parameters: {
      file_path: { type: "string", description: "Path to the file", title: "File path" },
    },
    output: { schema: { type: "string" }, render: () => [] },
    execute: async () => "ok",
  });
}

describe("工具说明不汉化", () => {
  test("工具描述、参数说明与 guidance 原文都保持上游原样", async () => {
    const app = await bootstrapApplication({
      providers: [...sessionModeTestProviders()],
      timeoutMs: 30_000,
    });
    onTestFinished(() => app.dispose().catch(() => {}));
    app.get(Tools).register(readTool());
    const agent = await app
      .get(AgentLoop)
      .create(SessionId(`guidance-${String(Math.random())}`), {
        provider: "deepseek-official",
        model: "deepseek-flash",
      });

    const definition = app
      .get(ToolRegistrations)
      .getAll(agent)
      .find((tool) => tool.name === "read");
    expect(definition).toBeDefined();
    expect(definition?.description).toBe(READ_DESCRIPTION);
    expect(definition?.guidance?.text).toBe(READ_GUIDANCE_TEXT);
    // 参数的说明性字段原样留着（只剥说明是旧行为，已退场）。
    const params = definition?.parameters as
      | { properties?: { file_path?: Record<string, unknown> } }
      | undefined;
    const filePath = params?.properties?.file_path;
    expect(filePath?.["type"]).toBe("string");
    expect(filePath?.["description"]).toBe("Path to the file");
    expect(filePath?.["title"]).toBe("File path");
  });
});
