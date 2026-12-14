// bundle 行声明的收窄：这条判据曾经多要一格 `entry`（`BundleRow` 里根本没有这个字段），
// 结果四个 bundle 包的 `dist/cordis.patch.yml` 全被渲染成「只有首行注释」，
// 发布出去之后 dsh 在 `overlay … must be a top-level YAML array` 上拒绝安装。
import { describe, expect, test } from "vitest";
import { bundleRowsOf, isBundleRow } from "../patch-rows.ts";

describe("bundle 行声明的收窄", () => {
  test("两种真实形状都留：改现有行（id / disabled / config）与插入新行（insert）", () => {
    // 直接抄 `packages/dsh-bundle/better-session/src/dsh-bundle.ts` 的形状。
    const rows = [
      { id: "session-persistence-jsonl", disabled: true },
      { id: "storage-domain", config: { backend: "rdb" } },
      {
        insert: [
          { id: "better-session", name: "@morlay/better-session", config: { type: "sqlite" } },
        ],
      },
    ];
    expect(bundleRowsOf({ rows })).toHaveLength(3);
  });

  test("垃圾形状一条都不留：没有 id 也没有 insert、insert 里缺 name", () => {
    const rows = [{ entry: "x" }, { id: 42 }, { insert: [{ id: "a" }] }, null];
    expect(bundleRowsOf({ rows })).toHaveLength(0);
  });

  test("模块上没有 rows 给空数组（不是抛错）", () => {
    expect(bundleRowsOf({})).toHaveLength(0);
  });

  test("判据只认形状，不认 `entry`：`entry` 不是 BundleRow 的字段", () => {
    expect(isBundleRow({ id: "storage-domain" })).toBe(true);
    expect(isBundleRow({ id: "storage-domain", entry: "whatever" })).toBe(true);
  });
});
