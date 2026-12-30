// 主题生成物（`tokens.generated.ts` 契约树 / 名字树、`theme-values.generated.ts` 浅 / 深值树）与上游样式表的
// 一致性（`just audit` 的「生成物与源一致」那一项）。
//
// 解析与渲染只有一份 home：`@local/theme-generator`（改上游样式表后跑它的 CLI 重生成）。
// 这里只做「读盘 → 与渲染结果比对 → 报不一致」。
//
// **没有 `vendor/` 树就跳过**（口径见 `vendor-tree.ts`）：源在上游只读副本里，夹具根上读不到是必然，
// 抛错或报红都是假信号。
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  GENERATED_PATH,
  GENERATED_VALUES_PATH,
  renderThemeTokens,
  renderThemeValues,
  upstreamThemeTokenDefaults,
  upstreamThemeTokenNames,
} from "@local/theme-generator";
import { hasVendorTree } from "./vendor-tree.ts";

/** 被守着的生成物（仓库根相对，第一份）：`@morlay/zephyr-ui/theme` 的契约树与名字树都来自它。 */
export const GUARDED_THEME_GENERATED_PATH = GENERATED_PATH;

/** 被守着的全部主题生成物（仓库根相对）：契约树 / 名字树 + 浅 / 深值树（类型安全引用 `vars`）。 */
export const GUARDED_THEME_GENERATED_PATHS: readonly string[] = [
  GENERATED_PATH,
  GENERATED_VALUES_PATH,
];

/** 主题契约生成物的判定结果：`skipped`（没有 vendor 树）与「判过（可能零违规）」是两件事，不能让调用方从空数组猜。 */
export type ThemeGeneratedCheck =
  | { readonly kind: "skipped" }
  | { readonly kind: "checked"; readonly violations: readonly string[] };

/**
 * 主题契约生成物与上游样式表的差异。
 * @param root - 仓库根。
 * @returns 跳过（没有 vendor 树）或违规明细（缺生成物 / 与源不一致）。
 */
export async function themeGeneratedCheck(root: string): Promise<ThemeGeneratedCheck> {
  if (!(await hasVendorTree(root))) return { kind: "skipped" };
  const names = await upstreamThemeTokenNames(root);
  const defaults = await upstreamThemeTokenDefaults(root);
  const targets: readonly { readonly path: string; readonly expected: string }[] = [
    { path: GENERATED_PATH, expected: renderThemeTokens(names, defaults) },
    { path: GENERATED_VALUES_PATH, expected: renderThemeValues(names, defaults) },
  ];
  const violations: string[] = [];
  for (const { path, expected } of targets) {
    const actual = await readFile(join(root, path), "utf8").catch(() => undefined);
    if (actual === undefined) {
      violations.push(
        `缺少生成物：${path}（跑 pnpm exec node devpackages/theme-generator/src/cli.ts）`,
      );
      continue;
    }
    if (actual !== expected) {
      violations.push(
        `${path} 与上游主题样式表不一致（跑 pnpm exec node devpackages/theme-generator/src/cli.ts 重生成）`,
      );
    }
  }
  return { kind: "checked", violations };
}
