// 连接调优参数：页缓存与 mmap 窗口的默认值，以及装配侧的覆盖。
//
// 判据读的是**连接上的 PRAGMA**（不是我们传进去的配置对象）：配置被忽略时这一条才会红。
import { join } from "node:path";
import { fragment } from "@morlay/zephyr-rdb";
import { openRdbBackend } from "@morlay/session-rdb";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { makeRoot, removeRoot } from "../../__tests__/support/host.ts";

// 打开一个临时库，读一条 PRAGMA 的数值（SQLite 的 `PRAGMA` 只能整句渲染，不能绑参数）。
async function pragmaOf(
  overrides: { cacheSizeKb?: number; mmapSize?: number },
  name: "cache_size" | "mmap_size",
): Promise<number> {
  const root = await makeRoot();
  onTestFinished(async () => await removeRoot(root));
  const backend = await openRdbBackend({
    type: "sqlite",
    path: join(root, "sessions.sqlite"),
    journalMode: "wal",
    busyTimeout: 5000,
    ...overrides,
  });
  try {
    const [row] = await backend.database.read<Record<string, unknown>>(fragment(`PRAGMA ${name}`));
    const value = row?.[name];
    if (typeof value !== "number") {
      throw new TypeError(`PRAGMA ${name} 读到的不是数字：${String(value)}`);
    }
    return value;
  } finally {
    await backend.close();
  }
}

describe("连接调优", () => {
  test("默认给大库留缓存：页缓存 256 MB、mmap 1 GB", async () => {
    // SQLite 的负值表示 KB。
    expect(await pragmaOf({}, "cache_size")).toBe(-262144);
    expect(await pragmaOf({}, "mmap_size")).toBe(1073741824);
  });

  test("装配可以覆盖（并允许关掉 mmap）", async () => {
    expect(await pragmaOf({ cacheSizeKb: 8192, mmapSize: 0 }, "cache_size")).toBe(-8192);
    expect(await pragmaOf({ cacheSizeKb: 8192, mmapSize: 0 }, "mmap_size")).toBe(0);
  });
});
