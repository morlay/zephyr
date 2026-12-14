// 钉**语义出口优先**：包根只是「具名 type 转出」，而转出源在 `exports` 里有具名出口 → 用那个出口。
//
// 为什么要有这条：`Principal` / `TypertResourceKind` 住在 `@deepseek-ai/dsh-typert-protocol` 的 `src/types.ts`，
// 而上游 `package.json` 里 `"./types": "./src/types.ts"` 是**公开的语义出口**。写包根只是「文本上包根转出了它」，
// 不是它真正的家——同一个包里入口自己声明的名字（`TypertResourceMap` 那类）才算「家在包根」。
//
// **判据与工具缺陷无关**：oxlint 看不见具名转出里的别名（债 `20261210`），但工具修好之后这些名字**也不回包根**：
// 语义出口优先是判据本身，不是绕行。
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { namedSemanticExportOf } from "../generate.ts";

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
const PKG = "@deepseek-ai/dsh-typert-protocol";

describe("语义出口优先：包根具名转出 → 转出源的具名出口", () => {
  test("`Principal` 住在 `src/types.ts`，而 `./types` 是具名出口 → 换成 `/types`", async () => {
    expect(await namedSemanticExportOf(upstreamRoot, PKG, "Principal")).toBe(PKG + "/types");
  });

  test("转出源在 `exports` 里**没有具名键**（只被 `./src/*` 通配覆盖）→ 返回空串（「只是转出」）", async () => {
    // `RemoteAccessResource` 由 `export type { … } from './remote-access.ts'` 转出，而 `./remote-access.ts`
    // 在 `exports` 里没有具名键（只有 `./src/*`）。
    // **不扩大到通配深路径**（那会把产物绑在上游文件路径上，产物闸抓不到），也不写包根 import
    // （消费侧的工具解析不到转出层这个名字，实测 TS2305）；空串是「只是转出」的哨兵，
    // 调用方据此让该成员退回索引访问形态。
    expect(await namedSemanticExportOf(upstreamRoot, PKG, "RemoteAccessResource")).toBe("");
  });

  test("只处理包根说明符（具名出口已经是具名出口，再换就是瞎换）", async () => {
    expect(await namedSemanticExportOf(upstreamRoot, PKG + "/types", "Principal")).toBeUndefined();
  });

  test("`./types` 那个出口真能取到它（换完要真验的那一半）", async () => {
    // 与 `product-gate.spec.ts` 的判据同源：三级证据（入口直接声明 / 具名转出链 / `export *`）。
    const { unresolvableUpstreamImportsOf } = await import("../generate.ts");
    expect(
      await unresolvableUpstreamImportsOf(
        [{ path: "probe.ts", text: 'import type { Principal } from "' + PKG + '/types";' }],
        upstreamRoot,
      ),
    ).toEqual([]);
  });
});
