// 结构版本的打开口径（`.agents/designs/20261209-结构迁移与版本.md` 的「设计与边界」6 与「接口与契约」2）：
//
// - `3` = 旧结构**可读**、数据迁移待执行：能打开、`user_version` 保持不动、只给一条指路 warn；
// - `4` = 已迁移（或新库刚认领）：没有待办，一条 warn 都没有；
// - 别的版本一律拒绝，库一个字节都不动。
//
// 打开**不改写 `user_version`**：它不是身份，4 只由离线迁移收尾时写（见 `data/store/legacy-tables.ts`）。
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openRdbBackend } from "@morlay/session-rdb";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { makeRoot, removeRoot } from "../../__tests__/support/host.ts";
import { numberOf } from "../../__tests__/support/sqlite.ts";
import { SessionStoreError } from "../errors.ts";

async function tempDatabase(): Promise<string> {
  const root = await makeRoot();
  onTestFinished(() => removeRoot(root));
  return join(root, "sessions.sqlite");
}

// 当前构建建一份库（新库直接是 4），再把它改成「上一版留下的库」的样子。
async function currentDatabase(): Promise<string> {
  const path = await tempDatabase();
  const backend = await openRdbBackend({
    type: "sqlite",
    path,
    journalMode: "wal",
    busyTimeout: 5000,
  });
  await backend.open();
  await backend.close();
  return path;
}

function stampStructureVersion(path: string, version: number): void {
  const db = new DatabaseSync(path);
  try {
    db.exec(`PRAGMA user_version = ${String(version)}`);
  } finally {
    db.close();
  }
}

function structureVersion(path: string): number {
  const db = new DatabaseSync(path);
  try {
    const row = db.prepare("PRAGMA user_version").get();
    return numberOf(row, "user_version");
  } finally {
    db.close();
  }
}

function tableExists(path: string, name: string): boolean {
  const db = new DatabaseSync(path);
  try {
    return (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !==
      undefined
    );
  } finally {
    db.close();
  }
}

async function open(path: string, warnings: string[] = []): Promise<void> {
  const backend = await openRdbBackend({
    type: "sqlite",
    path,
    journalMode: "wal",
    busyTimeout: 5000,
    warn: (message) => warnings.push(message),
  });
  await backend.open();
  await backend.close();
}

describe("结构版本的打开口径", () => {
  test("v3 库（user_version = 3）能打开：打开时跑完迁移并写成 4、旧表删掉", async () => {
    const path = await currentDatabase();
    const db = new DatabaseSync(path);
    try {
      // 上一版留下的库：结构版本 3 + 一张 v3 才有的表（它仍是结构漂移，那一侧的口径归 schema-drift.spec）。
      db.exec(
        'CREATE TABLE "t_storage_records" ("f_domain" TEXT NOT NULL, "f_table" TEXT NOT NULL, "f_key" TEXT NOT NULL, "f_value" TEXT NOT NULL)',
      );
      // 模拟「这版构建第一次打开这个库」：账本清空，迁移收尾才会真的跑。
      db.exec("DELETE FROM t_schema_migrations");
    } finally {
      db.close();
    }
    stampStructureVersion(path, 3);

    const warnings: string[] = [];
    await open(path, warnings);

    // 打开即最终态：迁移收尾把旧表删掉、写成 4，没有待办也没有漂移。
    expect(structureVersion(path)).toBe(4);
    expect(tableExists(path, "t_storage_records"), "旧表删掉了").toBe(false);
    expect(warnings).toEqual([]);
  });

  test("同一份库改成 user_version = 4 再打开：没有任何 warn", async () => {
    const path = await currentDatabase();
    stampStructureVersion(path, 3);
    await open(path);
    // 迁移收尾之后（4 = 已迁移）：旧表没了、版本是 4，打开不该再提示任何东西。
    stampStructureVersion(path, 4);

    const warnings: string[] = [];
    await open(path, warnings);
    expect(warnings).toEqual([]);
    expect(structureVersion(path)).toBe(4);
  });

  test("不认识的版本（2）仍然拒绝，且不动那份库", async () => {
    const path = await currentDatabase();
    stampStructureVersion(path, 2);

    const failure = await openRdbBackend({
      type: "sqlite",
      path,
      journalMode: "wal",
      busyTimeout: 5000,
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(SessionStoreError);
    expect(failure).toMatchObject({ code: "SESSION_STORAGE_INCOMPATIBLE" });
    // 报错里带可读版本清单：让人看得出「本构建认哪些」。
    expect(failure instanceof Error ? failure.message : String(failure)).toContain(
      "readable: 3, 4",
    );
    expect(structureVersion(path)).toBe(2);
  });
});
