// workspace 域的 global 与文档自洽：两个搬移来源合并之后，registry order 必须覆盖全部文档。
//
// 真机 6.2 GB 副本上踩到的形态：旧专用表搬来 16 个文档 + `t_storage_records` 搬来 11 个，文档 27 条，
// 但 global 只留了先到的那一份（16 个 id）——应用启动直接报
// `workspace domain is inconsistent: workspace ... is absent from registry order`。
// 口径：**原顺序不动**，缺的按 id 字典序追加；幂等。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { runOfflineMigrations } from "@morlay/zephyr-rdb";
import { openRdbBackend } from "@morlay/session-rdb";
import { describe, expect, test } from "vitest";
import { sessionMigrations } from "../store/migrations.ts";
import { numberOf } from "../../__tests__/support/sqlite.ts";

// 旧专用表 + 通用域存储的 records 表（workspace 域的两条来源）。
const LEGACY_DDL = [
  'CREATE TABLE "t_workspaces" ("f_workspace_id" text PRIMARY KEY, "f_path" text, "f_title" text, "f_created_at" text, "f_updated_at" text, "f_position" integer)',
  'CREATE TABLE "t_workspace_sessions" ("f_workspace_id" text, "f_session_id" text, "f_position" integer)',
  'CREATE TABLE "t_workspace_state" ("f_singleton" integer PRIMARY KEY, "f_initialized" integer, "f_pending_operation" text, "f_pending_workspace_id" text)',
  'CREATE TABLE "t_storage_records" ("f_domain" text, "f_table" text, "f_key" text, "f_value" text)',
];

interface Seeded {
  readonly path: string;
  /** 旧专用表里的 workspace id（registry order 的原始顺序）。 */
  readonly legacyIds: readonly string[];
  /** 只出现在 `t_storage_records` 里的 workspace id。 */
  readonly recordIds: readonly string[];
}

// 真机的数字：旧专用表 16 个、`t_storage_records` 另外 11 个。
async function seedTwoSources(): Promise<Seeded> {
  const dir = await mkdtemp(join(tmpdir(), "rdb-workspace-order-"));
  const path = join(dir, "sessions.sqlite");
  const backend = await openRdbBackend({ type: "sqlite", path, journalMode: "wal", busyTimeout: 5000 });
  await backend.close();

  const legacyIds = Array.from({ length: 16 }, (_value, index) => `w${String(index).padStart(2, "0")}`);
  const recordIds = Array.from({ length: 11 }, (_value, index) => `x${String(index).padStart(2, "0")}`);
  const db = new DatabaseSync(path);
  try {
    for (const statement of LEGACY_DDL) db.exec(statement);
    for (const [position, id] of legacyIds.entries()) {
      db.prepare('INSERT INTO "t_workspaces" VALUES (?, ?, ?, ?, ?, ?)').run(
        id,
        `/p/${id}`,
        id,
        "1",
        "2",
        position,
      );
    }
    db.prepare('INSERT INTO "t_workspace_state" VALUES (1, 1, NULL, NULL)').run();
    for (const [position, id] of recordIds.entries()) {
      db
        .prepare('INSERT INTO "t_storage_records" VALUES (?, ?, ?, ?)')
        .run(
          "workspace",
          "workspaces",
          id,
          JSON.stringify({ path: `/p/${id}`, title: id, sessionIds: [], createdAt: "1", updatedAt: "2" }),
        );
      void position;
    }
    db.exec("PRAGMA user_version = 3");
  } finally {
    db.close();
  }
  return { path, legacyIds, recordIds };
}

function workspaceGlobal(path: string): { workspaceIds: readonly string[] } & Record<string, unknown> {
  const db = new DatabaseSync(path);
  try {
    const row = db.prepare('SELECT "value" FROM "unit_globals" WHERE "unit" = \'workspace\'').get();
    return JSON.parse(String(row?.["value"]));
  } finally {
    db.close();
  }
}

function documentCount(path: string): number {
  const db = new DatabaseSync(path);
  try {
    return numberOf(db.prepare('SELECT COUNT(*) AS n FROM "u_workspace_workspaces"').get(), "n");
  } finally {
    db.close();
  }
}

// 同一段历史在两个来源里有两个 id、path 却相同（真机上「两条文档抢同一个目录」的形态）。
async function seedSharedPath(): Promise<{ path: string }> {
  const dir = await mkdtemp(join(tmpdir(), "rdb-workspace-shared-"));
  const path = join(dir, "sessions.sqlite");
  const backend = await openRdbBackend({ type: "sqlite", path, journalMode: "wal", busyTimeout: 5000 });
  await backend.close();
  const db = new DatabaseSync(path);
  try {
    for (const statement of LEGACY_DDL) db.exec(statement);
    // 旧专用表：w00 指 /work/shared；`t_storage_records`：x00 也指 /work/shared。
    db.prepare('INSERT INTO "t_workspaces" VALUES (?, ?, ?, ?, ?, ?)').run(
      "w00",
      "/work/shared",
      "shared",
      "1",
      "2",
      0,
    );
    db.prepare('INSERT INTO "t_workspace_state" VALUES (1, 1, NULL, NULL)').run();
    db.prepare('INSERT INTO "t_workspace_sessions" VALUES (?, ?, ?)').run("w00", "s-legacy", 0);
    db
      .prepare('INSERT INTO "t_storage_records" VALUES (?, ?, ?, ?)')
      .run(
        "workspace",
        "workspaces",
        "x00",
        JSON.stringify({ path: "/work/shared", title: "shared", sessionIds: ["s-record"], createdAt: "1", updatedAt: "2" }),
      );
    db.exec("PRAGMA user_version = 3");
  } finally {
    db.close();
  }
  return { path };
}

interface WorkspaceDocSnapshot {
  readonly path: string;
  readonly sessionIds: readonly string[];
}

function documentsOf(path: string): Record<string, WorkspaceDocSnapshot> {
  const db = new DatabaseSync(path);
  try {
    const rows = db.prepare('SELECT "key" AS k, "value" AS v FROM "u_workspace_workspaces"').all();
    const docs: Record<string, WorkspaceDocSnapshot> = {};
    for (const row of rows) {
      const parsed: unknown = JSON.parse(String(row["v"]));
      const record = parsed !== null && typeof parsed === "object" ? parsed : {};
      const sessionIds = Reflect.get(record, "sessionIds");
      docs[String(row["k"])] = {
        path: String(Reflect.get(record, "path") ?? ""),
        sessionIds: Array.isArray(sessionIds) ? sessionIds.map(String) : [],
      };
    }
    return docs;
  } finally {
    db.close();
  }
}

describe("workspace 域的 global 与文档自洽", () => {
  test("两个来源合并后：registry order 覆盖全部文档，原顺序不动、缺的按字典序追加", async () => {
    const seeded = await seedTwoSources();
    try {
      const backend = await openRdbBackend({
        type: "sqlite",
        path: seeded.path,
        journalMode: "wal",
        busyTimeout: 5000,
      });
      try {
        await runOfflineMigrations(backend.database, sessionMigrations());
      } finally {
        await backend.close();
      }

      expect(documentCount(seeded.path), "文档 = 两个来源的并集").toBe(27);
      const state = workspaceGlobal(seeded.path);
      expect(state.workspaceIds, "order 覆盖全部文档").toHaveLength(27);
      // 原有 16 个顺序不变，后面接上缺的 11 个（字典序）。
      expect([...state.workspaceIds]).toEqual([...seeded.legacyIds, ...[...seeded.recordIds].sort()]);
    } finally {
      await rm(join(seeded.path, ".."), { recursive: true, force: true });
    }
  });

  test("两条文档抢同一个 path：合成一条（归属合并），order 里只留一条", async () => {
    const seeded = await seedSharedPath();
    try {
      const backend = await openRdbBackend({
        type: "sqlite",
        path: seeded.path,
        journalMode: "wal",
        busyTimeout: 5000,
      });
      try {
        await runOfflineMigrations(backend.database, sessionMigrations());
      } finally {
        await backend.close();
      }

      const docs = documentsOf(seeded.path);
      expect(Object.keys(docs), "只留一条文档").toEqual(["w00"]);
      expect(docs["w00"]?.sessionIds, "两边的归属合并、顺序保持").toEqual(["s-legacy", "s-record"]);
      expect(workspaceGlobal(seeded.path).workspaceIds).toEqual(["w00"]);
    } finally {
      await rm(join(seeded.path, ".."), { recursive: true, force: true });
    }
  });

  test("重跑幂等：order 不再变长，global 的其它字段原样", async () => {
    const seeded = await seedTwoSources();
    try {
      const backend = await openRdbBackend({
        type: "sqlite",
        path: seeded.path,
        journalMode: "wal",
        busyTimeout: 5000,
      });
      try {
        await runOfflineMigrations(backend.database, sessionMigrations());
      } finally {
        await backend.close();
      }
      const once = workspaceGlobal(seeded.path);

      // 抹掉账本再跑一遍全部离线迁移（等价于「中断后再次整理」）。
      const db = new DatabaseSync(seeded.path);
      try {
        db.exec("DELETE FROM t_schema_migrations");
      } finally {
        db.close();
      }
      const again = await openRdbBackend({
        type: "sqlite",
        path: seeded.path,
        journalMode: "wal",
        busyTimeout: 5000,
      });
      try {
        await runOfflineMigrations(again.database, sessionMigrations());
      } finally {
        await again.close();
      }

      expect(workspaceGlobal(seeded.path)).toEqual(once);
      expect(documentCount(seeded.path)).toBe(27);
    } finally {
      await rm(join(seeded.path, ".."), { recursive: true, force: true });
    }
  });
});
