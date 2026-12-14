// 域存储换形状的搬移（**打开路径上的启动前提**）：旧里有的、新里没有的才补。
//
// 两条判据：① 打开库就搬（storage 域第一次 open 之前必须读到新形状），旧表行不删、结构版本仍是 3，
// 待办 warn 只剩会话级那几项；② 搬一次之后每域记录数不变，重跑不重复。
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openRdbBackend, type Backend } from "@morlay/session-rdb";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { makeRoot, removeRoot } from "../../__tests__/support/host.ts";
import { numberOf } from "../../__tests__/support/sqlite.ts";

const MIGRATION_ID = "20261209-domain-storage-shape";

async function freshDatabase(): Promise<string> {
  const root = await makeRoot();
  onTestFinished(async () => await removeRoot(root));
  const path = join(root, "sessions.sqlite");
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

// 上一版在介质上的样子：三张旧表 + 行（域记录、版本戳、检查点行）。
function seedLegacyShape(path: string): void {
  const db = new DatabaseSync(path);
  try {
    for (const statement of [
      "CREATE TABLE t_storage_units (f_name text PRIMARY KEY, f_version integer NOT NULL)",
      "CREATE TABLE t_storage_records (f_domain text NOT NULL, f_table text NOT NULL, f_key text NOT NULL, f_value text NOT NULL)",
      "CREATE TABLE t_session_projcache_row (f_id integer PRIMARY KEY AUTOINCREMENT, f_session_id text NOT NULL, f_key text NOT NULL, f_ver integer NOT NULL, f_seq integer NOT NULL, f_val text NOT NULL)",
    ]) {
      db.exec(statement);
    }
    db.prepare("INSERT INTO t_storage_units (f_name, f_version) VALUES ('workspace', 2)").run();
    const record = db.prepare("INSERT INTO t_storage_records VALUES (?, ?, ?, ?)");
    record.run(
      "workspace",
      "workspaces",
      "w1",
      JSON.stringify({
        path: "/p",
        title: "P",
        sessionIds: ["s1"],
        createdAt: "1",
        updatedAt: "2",
      }),
    );
    record.run("schedule", "tasks", "t1", JSON.stringify({ status: "active" }));
    record.run("cua_permissions_abc", "", "", JSON.stringify({ migrated: true }));
    db.prepare(
      "INSERT INTO t_session_projcache_row (f_session_id, f_key, f_ver, f_seq, f_val) VALUES (?, ?, ?, ?, ?)",
    ).run("s1", "turnOutline", 1, 2, JSON.stringify([1, 2]));
    db.prepare(
      "INSERT INTO t_sessions (f_session_id, f_version, f_created_at, f_incarnation, f_revision, f_head_sequence) VALUES ('s1', 3, 1, 'seed', 0, 2)",
    ).run();
    // 模拟「这版构建第一次打开这个库」：账本清空，全部迁移都会跑。
    db.exec("DELETE FROM t_schema_migrations");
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

function rowCount(path: string, sql: string): number {
  const db = new DatabaseSync(path);
  try {
    return numberOf(db.prepare(sql).get(), "n");
  } finally {
    db.close();
  }
}

function structureVersion(path: string): number {
  const db = new DatabaseSync(path);
  try {
    return numberOf(db.prepare("PRAGMA user_version").get(), "user_version");
  } finally {
    db.close();
  }
}

// 打开一份**上一版留下的库**：结构版本 3（4 = 已迁移，由「数据整理」收尾时写）。
function stampLegacyStructureVersion(path: string): void {
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA user_version = 3");
  } finally {
    db.close();
  }
}

async function open(path: string, warn?: (message: string) => void): Promise<Backend> {
  const backend = await openRdbBackend({
    type: "sqlite",
    path,
    journalMode: "wal",
    busyTimeout: 5000,
    ...(warn === undefined ? {} : { warn }),
  });
  await backend.open();
  return backend;
}

async function close(backend: Backend): Promise<void> {
  await backend.close();
}

describe("域存储换形状的搬移", () => {
  test("打开库就搬：新形状能读到全部域数据，旧表删掉、结构版本写成 4", async () => {
    const path = await freshDatabase();
    seedLegacyShape(path);
    stampLegacyStructureVersion(path);
    const warnings: string[] = [];
    const backend = await open(path, (message) => warnings.push(message));
    try {
      // 结构对齐建了新表，域迁移把旧行搬了进来（storage 域 open 之前就已就位）。
      expect(tableExists(path, "units")).toBe(true);
      expect(tableExists(path, "unit_globals")).toBe(true);
      expect(tableExists(path, "u_workspace_workspaces")).toBe(true);
      expect(await backend.storage.listDomainRecords("workspace", ["workspaces"])).toHaveLength(1);
      expect(await backend.storage.readDomainGlobal("cua_permissions_abc")).toEqual({
        migrated: true,
      });
      expect(await backend.storage.readUnitVersion("workspace")).toBe(2);
      // 旧表在同一次打开里删掉，结构版本写成 4：打开即最终态。
      expect(tableExists(path, "t_storage_records"), "旧表删掉了").toBe(false);
      expect(tableExists(path, "t_storage_units"), "旧表删掉了").toBe(false);
      expect(tableExists(path, "t_session_projcache_row"), "旧表删掉了").toBe(false);
      expect(structureVersion(path), "迁移收尾写成 4").toBe(4);
      // 没有「待办迁移」warn：清单里已经没有离线迁移。
      expect(warnings.filter((message) => message.includes("数据迁移待执行"))).toEqual([]);
    } finally {
      await close(backend);
    }
  });

  test("搬一次：每个域的记录数不变，重跑不重复", async () => {
    const path = await freshDatabase();
    seedLegacyShape(path);
    const backend = await open(path);
    try {
      // 域记录：条数不变、内容原样。
      const workspaces = await backend.storage.listDomainRecords("workspace", ["workspaces"]);
      expect(workspaces).toEqual([
        {
          table: "workspaces",
          key: "w1",
          value: { path: "/p", title: "P", sessionIds: ["s1"], createdAt: "1", updatedAt: "2" },
        },
      ]);
      expect(await backend.storage.listDomainRecords("schedule", ["tasks"])).toEqual([
        { table: "tasks", key: "t1", value: { status: "active" } },
      ]);
      // global（没有表的域）：进 `unit_globals`。
      expect(await backend.storage.readDomainGlobal("cua_permissions_abc")).toEqual({
        migrated: true,
      });
      // 检查点：一个会话一条记录，行原样。
      const entries = await backend.storage.loadProjcache();
      expect(entries.map((entry) => String(entry.sessionId))).toEqual(["s1"]);
      expect(entries[0]!.rows["turnOutline"]).toEqual({ ver: 1, seq: 2, val: [1, 2] });
      // 版本戳一起搬（旧 `t_storage_units` → `units`）。
      expect(await backend.storage.readUnitVersion("workspace")).toBe(2);

      // 旧表在收尾那一步删掉了（搬完之后才删）。
      expect(tableExists(path, "t_storage_records")).toBe(false);
    } finally {
      await close(backend);
    }

    // 幂等：抹掉账本再打开一次（等价于「中断后再次打开」），记录数不变
    // （每一条都是「旧里有的、新里没有的才补」）。
    const db = new DatabaseSync(path);
    try {
      db.prepare("DELETE FROM t_schema_migrations WHERE f_id = ?").run(MIGRATION_ID);
    } finally {
      db.close();
    }
    const again = await open(path);
    try {
      expect(await again.storage.listDomainRecords("workspace", ["workspaces"])).toHaveLength(1);
      expect(await again.storage.listDomainRecords("schedule", ["tasks"])).toHaveLength(1);
      expect(rowCount(path, "SELECT count(*) AS n FROM u_workspace_workspaces")).toBe(1);
      expect(rowCount(path, "SELECT count(*) AS n FROM u_session_projcache_sessions")).toBe(1);
    } finally {
      await close(again);
    }
  });
});
