// `describe_tool` 的渲染面：按组给 d.ts（doc 用上游 description 首行）+ 上游 `tool:*` 原文，不带组给按需组清单。
import { describe, expect, test } from "@morlay/session-mode/testing";
import { describeTools, groupEntries, groupListLines, guidanceLinesOf } from "@morlay/session-mode";

const ENTRIES = [
  { name: "read", description: "读文件\n第二条", guidance: { section: "tool:fs" } },
  { name: "write", description: "写文件", guidance: { section: "tool:fs" } },
  { name: "web_search", description: "搜网页", guidance: { section: "tool:web" } },
  { name: "mcp__agent-browser__open", description: "开网页" },
];

describe("groupEntries", () => {
  test("按上游 section 归并（MCP 一个 server 一组；落单工具并进 base 常驻组）", () => {
    const groups = groupEntries(ENTRIES);
    expect([...groups.keys()].sort()).toEqual(["base", "fs", "mcp:agent-browser"]);
    expect(groups.get("fs")?.tools.map((entry) => entry.name)).toEqual(["read", "write"]);
    expect(groups.get("fs")?.demand).toBe("on-demand");
    expect(groups.get("base")?.tools.map((entry) => entry.name)).toEqual(["web_search"]);
    expect(groups.get("base")?.demand).toBe("resident");
  });
});

describe("describeTools", () => {
  test("不带 group 给按需组清单（与常驻签名块同一份渲染）", () => {
    expect(groupListLines(ENTRIES)).toEqual([
      "- `fs` — 读文件",
      "- `mcp:*` — MCP 资源（每个 server 一组）",
    ]);
    expect(describeTools(ENTRIES)).toBe(groupListLines(ENTRIES).join("\n"));
  });

  test("带 group 给该组的 tools 成员声明（doc 取上游 description 首行）", () => {
    const text = describeTools(ENTRIES, "fs");
    expect(text).toContain("declare global {");
    expect(text).toContain("/** 读文件 */");
    expect(text).toContain("read(args: JsonValue): Promise<JsonValue>");
    expect(text).toContain("write(");
    expect(text).not.toContain("web_search");
    expect(text).not.toContain("第二条");
  });

  test("带 group 时 d.ts 之后跟组内每条工具的 `tool:<name>` section 原文", () => {
    const text = describeTools(ENTRIES, "fs", (name) =>
      name === "read" ? "上游对 read 的说明" : undefined,
    );
    expect(text.indexOf("```ts")).toBeLessThan(text.indexOf("上游对 read 的说明"));
    expect(text).toContain("上游对 read 的说明");
  });

  test("未知 group 给空串", () => {
    expect(describeTools(ENTRIES, "nope")).toBe("");
  });
});

describe("输出类型走 outputSchema 转换", () => {
  test("工具声明里的返回类型是该工具 outputSchema 转出来的 TS", () => {
    const text = describeTools(
      [
        {
          name: "read",
          description: "读文件",
          guidance: { section: "tool:fs" },
          outputSchema: {
            type: "object",
            additionalProperties: false,
            properties: { text: { type: "string" } },
          },
        },
      ],
      "base",
    );
    expect(text).toContain("read(args: JsonValue): Promise<{");
    expect(text).toContain("text?: string");
  });

  test("没有 outputSchema 时退回 JsonValue", () => {
    const text = describeTools([{ name: "read", description: "读文件" }], "base");
    expect(text).toContain("read(args: JsonValue): Promise<JsonValue>");
  });
});

describe("参数类型走 parametersSchema 转换", () => {
  test("args 是具体参数类型，不是 JsonValue", () => {
    const text = describeTools(
      [
        {
          name: "read",
          description: "读文件",
          parametersSchema: {
            type: "object",
            additionalProperties: false,
            properties: { file_path: { type: "string" }, offset: { type: "number" } },
            required: ["file_path"],
          },
        },
      ],
      "base",
    );
    expect(text).toContain("file_path: string");
    expect(text).not.toContain("args: JsonValue");
  });
});

describe("guidanceLinesOf：常驻工具的说明", () => {
  test("一个工具一条 `- 名字：guidance.text 原文`；函数形态用该组可见工具名调它，没 guidance / text 空的不列", () => {
    const lines = guidanceLinesOf([
      {
        name: "read",
        description: "读文件",
        guidance: { section: "tool:read", text: "Use read." },
      },
      {
        name: "subagent",
        description: "子代理",
        guidance: {
          section: "tool:subagent",
          text: (available) => `Use ${available.join(" / ")}.`,
        },
      },
      {
        name: "delegate",
        description: "派活",
        guidance: {
          section: "tool:subagent",
          text: (available) => `Use ${available.join(" / ")}.`,
        },
      },
      { name: "bash", description: "执行命令" },
      { name: "write", description: "写文件", guidance: { section: "tool:write", text: "   " } },
    ]);
    expect(lines).toEqual([
      "- `delegate`：Use delegate / subagent.",
      "- `read`：Use read.",
      "- `subagent`：Use delegate / subagent.",
    ]);
  });
});
