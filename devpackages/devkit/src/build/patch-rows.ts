// bundle 入口模块里 `rows` 的读口：`import()` 回来的是外部形状，逐条按 `BundleRow` 收一次。
//
// 收窄写在这里而不是 `one.ts` 里：那个文件是**脚本**（顶层 await + `process.cwd()`），没法被用例直接引；
// 而这条判据曾经写错一次（要求每条都有 `id` 与 `entry`，可 `BundleRow` 里根本没有 `entry`），
// 结果是四个 bundle 包的 `dist/cordis.patch.yml` 全被渲染成「只有首行注释」，
// 发布后 dsh 在 `overlay … must be a top-level YAML array` 上拒绝安装。
import { propertyOf, stringOf } from "../shape.ts";
import type { BundleRow } from "./package-exports.ts";

/**
 * bundle 入口模块里的 `rows`（`import()` 回来的是外部形状）。
 * @param module - 模块面。
 * @returns 行声明。
 */
export function bundleRowsOf(module: unknown): readonly BundleRow[] {
  const rows = propertyOf(module, "rows");
  return Array.isArray(rows) ? rows.filter(isBundleRow) : [];
}

/**
 * 判据：值是 bundle 行声明。
 *
 * 两档形状（见 `BundleRow`）：改现有行要 `id`（可带 `disabled` / `config`）；插入新行只要 `insert` 是数组、
 * 每项有 `id` 与 `name`。**不要多要求一格**：多要一格就会把真实的行声明整批滤掉。
 * @param value - 候选值。
 * @returns 是不是行声明。
 */
export function isBundleRow(value: unknown): value is BundleRow {
  const insert = propertyOf(value, "insert");
  if (Array.isArray(insert)) {
    return insert.every(
      (item) => stringOf(item, "id") !== undefined && stringOf(item, "name") !== undefined,
    );
  }
  return stringOf(value, "id") !== undefined;
}
