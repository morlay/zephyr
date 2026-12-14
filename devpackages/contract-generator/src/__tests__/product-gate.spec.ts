// 钉**产物闸**：生成物里每条 `import type { X } from "<上游>"`，该说明符上必须真的导出 `X`。
//
// 为什么要有这份 spec：写出去一个上游拿不到的名字 = 产物 TS2305/TS2724，而报错位置在产物里、离根因很远
// （`SessionId` 那次就是靠产物报错才发现）。这条把它变成**生成期就红**。
//
// **判据必须是源码文本 + 三级证据，不能用类型检查器**：oxlint 的类型感知在「包根具名转出 + 类型别名」上会漏
// （`@deepseek-ai/dsh-typert-protocol` 的 `Principal` 连 `PeerId` 都取不到，而 `tsc` 取得到，见债 `20261210`）。
// 拿检查器当判据，这条检查会跟着它的缺陷一起漂——所以下面第一条用例专门钉「检查器说拿不到、文本说拿得到」的那个名字。
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { unresolvableUpstreamImportsOf } from "../generate.ts";

/**
 * 仓库根：从 cwd 往上找，不假设 cwd（两种跑法都要能用）。
 */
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
/** 上游根（只读副本）。 */
const upstreamRoot = join(repoRoot, "vendor", "deepseek-harness");

/**
 * 造一份产物（只关心 import 段）。
 * @param text - 内容。
 * @returns 产物文件。
 */
const artifactOf = (text: string): { path: string; text: string } => ({
  path: "probe.contract.ts",
  text,
});

describe("产物闸：引用的上游名字取不到就红", () => {
  test("上游真导出的名字（经具名 type 转出）→ 不报——**即使检查器说它不存在**", async () => {
    // `Principal` 在 `dsh-typert-protocol` 包根是 `export type { … } from './types.ts'` 转出的；
    // oxlint 类型感知取不到它，源码文本取得到，`tsc` 也取得到 ⇒ 判据按文本判，不报。
    const problems = await unresolvableUpstreamImportsOf(
      [artifactOf('import type { Principal } from "@deepseek-ai/dsh-typert-protocol";')],
      upstreamRoot,
    );
    expect(problems).toEqual([]);
  });

  test("深路径说明符（`…/src/x.ts`）照样要真验，不因为「通配入口」放过", async () => {
    // `src/tool-registration.ts` 里确实有 `CuaPrograms`；`src/index.ts` 里没有 `NoSuchName`。
    expect(
      await unresolvableUpstreamImportsOf(
        [
          artifactOf(
            'import type { CuaPrograms } from "@deepseek-ai/dsh-cua/src/tool-registration.ts";',
          ),
        ],
        upstreamRoot,
      ),
    ).toEqual([]);
    expect(
      await unresolvableUpstreamImportsOf(
        [artifactOf('import type { NoSuchName } from "@deepseek-ai/dsh-cua/src/index.ts";')],
        upstreamRoot,
      ),
    ).toEqual(["probe.contract.ts: NoSuchName ← @deepseek-ai/dsh-cua/src/index.ts"]);
  });

  test("本仓说明符（`@morlay/*`）不归这条判据管（承载者出口由 G11 负责）", async () => {
    const problems = await unresolvableUpstreamImportsOf(
      [artifactOf('import type { Whatever } from "@morlay/dsh-session/contract";')],
      upstreamRoot,
    );
    expect(problems).toEqual([]);
  });
});
