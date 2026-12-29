// 钉**手写自声明接管品牌名**的判据：契约面 `_internal/` 已声明同名（类型或值）时，生成物不再从上游重复转出它。
//
// 为什么要有这份 spec：同一个出口里两个同名导出，要么 TS2308（两份类型 / 两份值），要么值遮蔽类型
// （TS2749：`callId: ToolCallId` 得到「指的是一个值」）。`ToolCallId` 是第一个真撞上这情形的品牌名——
// 契约面既要给类型、又要给 `isToolCallId` / `ToolCallId(字符串)` 两个值。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { UpstreamFacts } from "../facts.ts";
import { brandTakeoversOf } from "../generate.ts";
import { renderBrand } from "../render.ts";

/** 夹具包目录（相对仓库根）。 */
const LAYER = "packages/agent/dsh-probe";

/** 上游 `@deepseek-ai/dsh-llm` 的品牌事实（六个品牌类型都在 `src/brand.ts`；包根铸造器不记在清单里）。 */
const LLM_BRANDS: UpstreamFacts = {
  name: "@deepseek-ai/dsh-llm",
  dir: "packages/llm/llm",
  hasRemoteFace: false,
  contextServices: [],
  brandModulePath: "src/brand.ts",
  brandCastFunctions: [],
};

/** 品牌模块按语义入口解析出来的分组（真实上游是 `@deepseek-ai/dsh-llm/types`）。 */
const BRAND_GROUPS = [
  {
    specifier: "@deepseek-ai/dsh-llm/types",
    names: ["LlmAttemptId", "MessageId", "ProviderRequestId", "ToolCallId"],
  },
];

/**
 * 造一个只在 `_internal/` 有手写物的仓库根，跑完删掉（不用钩子：`vitest/no-hooks` 在本仓是 error）。
 * @param files - `_internal/` 下的文件名 → 文本。
 * @param run - 用例主体，入参是仓库根。
 */
async function withInternal(
  files: Readonly<Record<string, string>>,
  run: (root: string) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "contract-generator-brand-"));
  try {
    const dir = join(root, LAYER, "src", "contract", "_internal");
    await mkdir(dir, { recursive: true });
    for (const [name, text] of Object.entries(files)) {
      await writeFile(join(dir, name), text, "utf8");
    }
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe("brand 转出：手写自声明接管的品牌名不再重复转出", () => {
  test("没有接管时照旧：名字全在、没有接管注释", () => {
    const text = renderBrand(LLM_BRANDS, BRAND_GROUPS);
    expect(text).toContain(
      'export type { LlmAttemptId, MessageId, ProviderRequestId, ToolCallId } from "@deepseek-ai/dsh-llm/types";',
    );
    expect(text).not.toContain("手写自声明接管");
  });

  test("接管的那个名字被滤掉，其余照常转出，并写一行接管注释（可审计）", () => {
    const text = renderBrand(LLM_BRANDS, BRAND_GROUPS, [
      { name: "ToolCallId", file: "_internal/tool-call-id.contract.ts" },
    ]);
    expect(text).toContain(
      'export type { LlmAttemptId, MessageId, ProviderRequestId } from "@deepseek-ai/dsh-llm/types";',
    );
    expect(text).not.toContain("ToolCallId,");
    expect(text).toContain("手写自声明接管：ToolCallId（_internal/tool-call-id.contract.ts）");
  });

  test("全被接管时不退回深路径 `export *`（那会把被接管的名字又带回来）", () => {
    const takenOver = BRAND_GROUPS[0]?.names.map((name) => ({
      name,
      file: "_internal/brands.contract.ts",
    }));
    const text = renderBrand(LLM_BRANDS, BRAND_GROUPS, takenOver ?? []);
    expect(text).not.toContain("export *");
    expect(text).not.toContain("export type {");
  });

  test("包根铸造器被接管时同样不重复转出（与手写那份二选一）", () => {
    const text = renderBrand(
      {
        ...LLM_BRANDS,
        brandModulePath: null,
        brandCastFunctions: ["WorkspaceId", "SessionTitleProviderId"],
      },
      [],
      [{ name: "WorkspaceId", file: "_internal/workspace-id.ts" }],
    );
    expect(text).toContain('export { SessionTitleProviderId } from "@deepseek-ai/dsh-llm";');
    expect(text).not.toContain("export { WorkspaceId }");
  });
});

describe("brandTakeoversOf：判 `_internal/` 里声明了什么（不是出现过什么）", () => {
  test("自声明（类型 + 同名函数）命中，并指出那个文件", async () => {
    await withInternal(
      {
        "tool-call-id.contract.ts": [
          "export type ToolCallId = string;",
          "export function ToolCallId(id: string): ToolCallId { return id; }",
        ].join("\n"),
        "index.ts": 'export * from "./tool-call-id.contract.ts";',
      },
      async (root) => {
        expect(await brandTakeoversOf(root, LAYER, ["ToolCallId", "MessageId"])).toEqual([
          { name: "ToolCallId", file: "_internal/tool-call-id.contract.ts" },
        ]);
      },
    );
  });

  test("注释里提到名字不算声明", async () => {
    await withInternal(
      { "notes.ts": "// ToolCallId 由别处出\nexport const nothing = 1;" },
      async (root) => {
        expect(await brandTakeoversOf(root, LAYER, ["ToolCallId"])).toEqual([]);
      },
    );
  });

  test("`_internal/` 不存在时零命中（不是报错）", async () => {
    const root = await mkdtemp(join(tmpdir(), "contract-generator-brand-empty-"));
    try {
      expect(await brandTakeoversOf(root, LAYER, ["ToolCallId"])).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
