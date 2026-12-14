// 钉**「源码路径 → 包出口」的映射**：`Context` 里 `import("./x.ts")` 型的路径是相对**声明所在文件**的。
//
// 实测缺陷：`dsh-api-session-controller/src/client/index.ts:102` 写着
// `sessions: import('./contract/sessions.ts').ISessions`，生成器直接拼包名 →
// `@deepseek-ai/dsh-api-session-controller/contract/sessions.ts`（丢了 `client/` 段，`exports` 里没有 `./contract/*`）。
// 这是 TS2307：说明符本身解析不到，而「名字真 export」那道闸抓不到它（读不到入口 → 只能放过）。
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { specifierOfDeclaredImport, unresolvableUpstreamSpecifiersOf } from "../generate.ts";

/** 仓库根：从 cwd 往上找，不假设 cwd。 */
const repoRoot = await (async (): Promise<string> => {
  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    const found = await access(
      join(dir, "vendor", "deepseek-harness", "package-exports.json"),
    ).then(
      () => true,
      () => false,
    );
    if (found) return dir;
    dir = resolve(dir, "..");
  }
  return process.cwd();
})();
const upstreamRoot = join(repoRoot, "vendor", "deepseek-harness");

describe('`import("./x.ts")` 型成员：源码路径 → 具名出口（最长前缀匹配）', () => {
  test("`src/client/contract/sessions.ts` → 命中最长前缀 `./client`（不是直接拼成 `/contract/sessions.ts`）", async () => {
    const packageDir = join(upstreamRoot, "packages/api/session-controller");
    const specifier = await specifierOfDeclaredImport(
      upstreamRoot,
      "@deepseek-ai/dsh-api-session-controller",
      packageDir,
      join(packageDir, "src/client/index.ts"),
      "./contract/sessions.ts",
    );
    expect(specifier).toBe("@deepseek-ai/dsh-api-session-controller/client");
  });

  test("`src/types.ts`（在包根那一枝）→ 命中 `./types`", async () => {
    const packageDir = join(upstreamRoot, "packages/typert/protocol");
    const specifier = await specifierOfDeclaredImport(
      upstreamRoot,
      "@deepseek-ai/dsh-typert-protocol",
      packageDir,
      join(packageDir, "src/index.ts"),
      "./types.ts",
    );
    expect(specifier).toBe("@deepseek-ai/dsh-typert-protocol/types");
  });
});

describe("产物闸第二道门：说明符本身要能在 `exports` 里解析到", () => {
  test("丢段的说明符（`/contract/sessions.ts`）→ 报；真出口（`/client`）→ 不报", async () => {
    const problems = await unresolvableUpstreamSpecifiersOf(
      [
        {
          path: "probe.contract.client.ts",
          text: [
            'import type { ISessions } from "@deepseek-ai/dsh-api-session-controller/client";',
            'import type { Broken } from "@deepseek-ai/dsh-api-session-controller/contract/sessions.ts";',
          ].join(String.fromCharCode(10)),
        },
      ],
      upstreamRoot,
    );
    expect(problems).toEqual([
      "probe.contract.client.ts: @deepseek-ai/dsh-api-session-controller/contract/sessions.ts",
    ]);
  });

  test("清单外的上游包（`@deepseek-ai/cordis`）不归这条管", async () => {
    const problems = await unresolvableUpstreamSpecifiersOf(
      [{ path: "probe.ts", text: 'import type { Context } from "@deepseek-ai/cordis";' }],
      upstreamRoot,
    );
    expect(problems).toEqual([]);
  });
});
