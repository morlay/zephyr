// 钉**「按源码文本判导出」的形态覆盖**：TS 的转出写法有几种，漏一种就是一次误报。
//
// 为什么要有这份 spec：产物闸（`unresolvableUpstreamImportsOf`）是这几轮最有价值的产出，但它自己的判据
// 也要有覆盖——这次漏的是 `export type * from`（`@deepseek-ai/dsh-subagent/src/client.ts:8` 就是这种，
// `SubagentAddress` 只能经它取到），上一次漏的是「深路径说明符不真验」。**误报一次，人就开始不信闸。**
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { declaresExportOf, unresolvableUpstreamImportsOf } from "../generate.ts";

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

describe("`declaresExportOf`：转出形态必须列全", () => {
  test("直接声明（含 `declare` / `default` / `abstract` 修饰）", () => {
    expect(declaresExportOf("export type Probe = string;", "Probe")).toBe(true);
    expect(declaresExportOf("export interface Probe {", "Probe")).toBe(true);
    expect(declaresExportOf("export declare class Probe {", "Probe")).toBe(true);
    expect(declaresExportOf("export default class Probe {", "Probe")).toBe(true);
    expect(declaresExportOf("export abstract class Probe {", "Probe")).toBe(true);
  });

  test("具名转出：`export type { X } from` / 内联 `export { type X }`", () => {
    expect(declaresExportOf("export type { Probe } from './x.ts';", "Probe")).toBe(true);
    expect(declaresExportOf("export { type Probe } from './x.ts';", "Probe")).toBe(true);
    expect(declaresExportOf("export { Probe as Renamed } from './x.ts';", "Probe")).toBe(true);
  });

  test("通配：`export * from` 与 `export type * from` 都算（后者只在验证时算）", () => {
    expect(declaresExportOf("export * from './x.ts';", "Probe", true)).toBe(true);
    // **这条是这次修的**：`dsh-subagent/src/client.ts:8` 就是它。
    expect(declaresExportOf("export type * from './control-types.ts';", "Probe", true)).toBe(true);
    // 「找谁转出了它」时不能用通配（对谁都成立）→ `viaWildcard = false` 一律不算。
    expect(declaresExportOf("export * from './x.ts';", "Probe")).toBe(false);
    expect(declaresExportOf("export type * from './x.ts';", "Probe")).toBe(false);
  });

  test("`export * as ns from` **不算**：它导出的是一个命名空间，不是逐个名字", () => {
    expect(declaresExportOf("export * as ns from './x.ts';", "Probe", true)).toBe(false);
  });

  test("只是「出现过」不算（注释 / 签名里用到都不算）", () => {
    expect(declaresExportOf("// 提到 Probe\nconst x: Probe = 1;", "Probe")).toBe(false);
  });
});

describe("产物闸用真实包验：`dsh-subagent/client` 的 `SubagentAddress`", () => {
  test("`export type *` 那一级取到的名字不报红", async () => {
    // 上游：`control-types.ts:63` 声明、`client.ts:8` 用 `export type * from` 转出、
    // `package.json` 的 `./client` 指向 `client.ts`。修之前这里会误报 TS2305。
    const problems = await unresolvableUpstreamImportsOf(
      [
        {
          path: "probe.contract.client.ts",
          text: 'import type { SubagentAddress } from "@deepseek-ai/dsh-subagent/client";',
        },
      ],
      upstreamRoot,
    );
    expect(problems).toEqual([]);
  });
});
