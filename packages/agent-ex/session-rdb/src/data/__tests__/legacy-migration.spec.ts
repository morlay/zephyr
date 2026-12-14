// v3 → v4 的迁移（M6）：启动前提的域数据在打开时搬、会话级搬移由整理触发、整理收尾删旧表并写版本 4、中断可重跑。
//
// 判据见 `.agents/designs/20261209-结构迁移与版本.md`：
// 1. 打开 v3 库：域数据已搬进新形状（workspace 自洽可读），会话级旧表还在、行数不变、只有一条待办提示；
// 2. 点「数据整理」后：结构版本 4、旧表 0 张、各域记录数不变；
// 3. 中断后再次整理：不产生重复行、迁移继续完成。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase, runOfflineMigrations } from "@morlay/zephyr-rdb";
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { openRdbBackend } from "@morlay/session-rdb";
import type { Backend } from "../backend.ts";
import { describe, expect, test } from "vitest";
import { sessionMigrations } from "../store/migrations.ts";
import { dropLegacyTables } from "../store/legacy-tables.ts";
import { readInheritance } from "../store/inheritance.ts";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { mount } from "../../__tests__/support/base.ts";
import { numberOf } from "../../__tests__/support/sqlite.ts";

// 一个带用量的两回合日志（seq 0..11，两个 assistant/message 各带一份 usage）。
function parentLog(totalTokens: number): SessionEvent[] {
  return [...turnLog(0, 1), ...turnLog(6, 2)].map((event) =>
    event.type === "assistant/message"
      ? {
          ...event,
          data: {
            ...event.data,
            usage: {
              inputTokens: totalTokens - 1,
              outputTokens: 1,
              cacheReadTokens: 0,
              reasoningTokens: 0,
              totalTokens,
            },
          },
        }
      : event,
  );
}

// v3 才有的旧表（数据迁移读它们、收尾删它们）：列名与当年的 DDL 一致（迁移按这些列 select）。
const LEGACY_DDL = [
  'CREATE TABLE "t_storage_records" ("f_domain" text, "f_table" text, "f_key" text, "f_value" text)',
  'CREATE TABLE "t_storage_globals" ("f_domain" text PRIMARY KEY, "f_value" text)',
  'CREATE TABLE "t_workspaces" ("f_workspace_id" text PRIMARY KEY, "f_path" text, "f_title" text, "f_created_at" text, "f_updated_at" text, "f_position" integer)',
  'CREATE TABLE "t_workspace_sessions" ("f_workspace_id" text, "f_session_id" text, "f_position" integer)',
  'CREATE TABLE "t_workspace_state" ("f_singleton" integer PRIMARY KEY, "f_initialized" integer, "f_pending_operation" text, "f_pending_workspace_id" text)',
  'CREATE TABLE "t_schedule_tasks" ("f_id" text PRIMARY KEY, "f_session_id" text, "f_status" text, "f_record" text, "f_last_delivery" text, "f_delivery_history" text)',
  // 真实的 6.2 GB 副本里它存在且有行（`units` 6 行 / `t_storage_units` 5 行）：对账必须覆盖这条。
  'CREATE TABLE "t_storage_units" ("f_name" text PRIMARY KEY, "f_version" integer)',
  // cua 授权的旧表：只删不搬（内容不进新形状）。
  'CREATE TABLE "t_cua_permissions" ("f_domain" text PRIMARY KEY, "f_value" text NOT NULL)',
];

// v3 里的旧表数据：一条域 global（归档集合）+ 一条工作区记录。
const LEGACY_ROWS = [
  "INSERT INTO \"t_storage_records\" VALUES ('workspace', '', 'k1', '{\"archivedSessionIds\":[]}')",
  "INSERT INTO \"t_storage_records\" VALUES ('workspace', 'workspaces', 'w1', '{\"path\":\"/work\"}')",
  "INSERT INTO \"t_workspaces\" VALUES ('w1', '/work', 'work', '1', '1', 0)",
  "INSERT INTO \"t_storage_units\" VALUES ('session_projcache', 7)",
  'INSERT INTO "t_cua_permissions" VALUES (\'cua_permissions_test\', \'{"migrated":true,"applications":{}}\')',
];

interface Seeded {
  readonly path: string;
  readonly counts: { sessions: number; events: number; bridges: number; turns: number };
}

// 一个 v3 形状的库：v4 结构 + 旧表 + 一个「复制前缀」的旧子会话 + 结构版本 3。
// 旧子会话的做法：先用现在的 fork 建出来（零复制），再按 v3 的样子把前缀桥接行复制进子会话、删掉继承行。
async function seedV3(): Promise<Seeded> {
  const dir = await mkdtemp(join(tmpdir(), "rdb-legacy-migration-"));
  const path = join(dir, "sessions.sqlite");
  const mounted = await mount({ config: { type: "sqlite", path } });
  try {
    const parent = await mounted.persistence.create(meta("p"));
    try {
      await parent.append(parentLog(100));
    } finally {
      await parent.close();
    }
    const child = await mounted.persistence.create(
      { ...meta("c"), isSeeded: true },
      {
        inheritedEventCount: SessionLogOffset(6),
        parentSource: {
          sessionId: SessionId("p"),
          endSeq: SessionLogOffset(6),
          events: [
            ...parentLog(100).slice(0, 6),
            { type: "session/end-seed", seq: SessionSeq(6), time: 1, data: { inherited: true } },
          ],
        },
      },
    );
    await child.close();
  } finally {
    await mounted.dispose();
  }

  const db = new DatabaseSync(path);
  try {
    // v3 的形状：子会话自己复制了一份前缀，且没有继承行。
    db.exec('DELETE FROM "t_session_inheritance"');
    db.exec(
      'INSERT INTO "t_session_events" (f_session_id, f_event_id, f_sequence, f_surface_op) ' +
        "SELECT 'c', f_event_id, f_sequence, f_surface_op FROM \"t_session_events\" " +
        "WHERE f_session_id = 'p' AND f_sequence < 6",
    );
    for (const statement of LEGACY_DDL) db.exec(statement);
    for (const statement of LEGACY_ROWS) db.exec(statement);
    // 模拟「这版构建第一次打开这个库」：账本清空，打开时全部迁移都会跑。
    db.exec("DELETE FROM t_schema_migrations");
    // 结构版本：v3 库（打开跑完全部迁移后由收尾写成 4）。
    db.exec("PRAGMA user_version = 3");
    return {
      path,
      counts: {
        sessions: countOf(db, "t_sessions"),
        events: countOf(db, "t_events"),
        bridges: countOf(db, "t_session_events"),
        turns: countOf(db, "t_session_turns"),
      },
    };
  } finally {
    db.close();
  }
}

function countOf(db: DatabaseSync, table: string): number {
  return numberOf(db.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get(), "n");
}

// 各域记录数（新形状）：`unit_globals` + 每张 `u_<unit>_<table>` 的行之和。
function domainRowCount(db: DatabaseSync): number {
  let total = countOf(db, "unit_globals");
  const names = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'u\\_%' ESCAPE '\\'",
    )
    .all()
    .map((row) => String(row["name"]));
  for (const name of names) total += countOf(db, name);
  return total;
}

function tableNames(path: string): string[] {
  const db = new DatabaseSync(path);
  try {
    return db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => String(row["name"]));
  } finally {
    db.close();
  }
}

// 只造「旧版本戳表 + 新版版本戳表」这一对（真机上那条误报的形状）：
// `t_storage_units` 有行，`units` 有行（migrated）或空（没搬完）。
async function seedUnitsCase(options: { readonly migrated: boolean }): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "rdb-legacy-units-"));
  const path = join(dir, "sessions.sqlite");
  const backend = await open(path);
  await backend.close();
  const db = new DatabaseSync(path);
  try {
    db.exec('CREATE TABLE "t_storage_units" ("f_name" text PRIMARY KEY, "f_version" integer)');
    db.exec("INSERT INTO \"t_storage_units\" VALUES ('workspace', 3)");
    if (options.migrated) {
      db.exec('INSERT INTO "units" ("name", "version") VALUES (\'workspace\', 3)');
    }
    db.exec("PRAGMA user_version = 3");
  } finally {
    db.close();
  }
  return path;
}

async function countIn(path: string, table: string): Promise<number> {
  const db = new DatabaseSync(path);
  try {
    return countOf(db, table);
  } finally {
    db.close();
  }
}

function userVersionOf(path: string): number {
  const db = new DatabaseSync(path);
  try {
    return numberOf(db.prepare("PRAGMA user_version").get(), "user_version");
  } finally {
    db.close();
  }
}

async function open(path: string, warn?: (message: string) => void): Promise<Backend> {
  return await openRdbBackend({
    type: "sqlite",
    path,
    journalMode: "wal",
    busyTimeout: 5000,
    ...(warn === undefined ? {} : { warn }),
  });
}

describe("v3 → v4 的迁移", () => {
  test("打开 v3 库：一次打开跑完全部迁移（旧表 0 张、版本 4、旧 fork 认回）", async () => {
    const seeded = await seedV3();
    try {
      const warnings: string[] = [];
      const backend = await open(seeded.path, (message) => warnings.push(message));
      try {
        // 旧表全部删掉（含只删不搬的 `t_cua_permissions`）。
        const names = tableNames(seeded.path);
        for (const legacy of [
          "t_storage_records",
          "t_storage_globals",
          "t_storage_units",
          "t_workspaces",
          "t_workspace_sessions",
          "t_workspace_state",
          "t_schedule_tasks",
          "t_cua_permissions",
        ]) {
          expect(names, "旧表删掉了").not.toContain(legacy);
        }
        // 版本 4（迁移收尾写的）：打开即最终态。
        expect(userVersionOf(seeded.path), "打开跑完迁移并写成 4").toBe(4);
        // 域数据真的搬过来了（storage 域 open 之前就位）。
        expect(await countIn(seeded.path, "u_workspace_workspaces"), "工作区记录搬进域表").toBe(1);
        expect(await countIn(seeded.path, "unit_globals"), "域 global 搬进 unit_globals").toBe(1);
        // 旧 fork 认回父会话：继承行在，子会话复制的前缀行删掉。
        expect(await readInheritance(backend.database, "c")).toMatchObject({
          parentSessionId: "p",
          uptoSeq: 5,
          uptoTurn: 1,
        });
        expect(await countIn(seeded.path, "t_session_events")).toBe(seeded.counts.bridges - 6);
        // 没有「待办迁移」也没有结构漂移（旧表已在同一次打开里删掉）。
        expect(warnings.filter((message) => message.includes("数据迁移"))).toEqual([]);
        expect(warnings.filter((message) => message.includes("漂移"))).toEqual([]);
      } finally {
        await backend.close();
      }

      // 读出来：子会话的 7 条 = 父会话前 6 条 + 自己那条继承标记（逐条相同）。
      const mounted = await mount({ config: { type: "sqlite", path: seeded.path } });
      try {
        const parent = await mounted.persistence.load(SessionId("p"));
        const child = await mounted.persistence.load(SessionId("c"));
        expect(child.events.map((event) => event.seq)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        expect(child.events.slice(0, 6)).toEqual(parent.events.slice(0, 6));
      } finally {
        await mounted.dispose();
      }
    } finally {
      await rm(join(seeded.path, ".."), { recursive: true, force: true });
    }
  });

  test("打开即最终态：旧 fork 改成继承、前缀行删掉、读出来与父前缀逐条相同", async () => {
    const seeded = await seedV3();
    try {
      const backend = await open(seeded.path);
      try {
        // 「数据整理」不再跑迁移：离线入口是空的（迁移全在打开路径上跑完了）。
        expect(await runOfflineMigrations(backend.database, sessionMigrations())).toEqual([]);

        // 旧表 0 张（含只删不搬的 `t_cua_permissions`）。
        const names = tableNames(seeded.path);
        expect(names).not.toContain("t_storage_records");
        expect(names).not.toContain("t_workspaces");
        expect(names, "cua 授权的旧表只删不搬").not.toContain("t_cua_permissions");
        // 版本 4（迁移收尾写的）。
        expect(userVersionOf(seeded.path)).toBe(4);

        // 旧域数据真的搬过来了（否则「对账相等」会是 0 与 0 的假绿）：
        // 一条工作区记录进 `u_workspace_workspaces`，一条域 global 进 `unit_globals`。
        expect(await countIn(seeded.path, "u_workspace_workspaces"), "工作区记录搬进域表").toBe(1);
        expect(await countIn(seeded.path, "unit_globals"), "域 global 搬进 unit_globals").toBe(1);

        // 旧 fork 认回父会话：继承行在，子会话只剩自己那一条前缀行（第 7 条是继承标记）。
        const inheritance = await readInheritance(backend.database, "c");
        expect(inheritance).toMatchObject({ parentSessionId: "p", uptoSeq: 5, uptoTurn: 1 });
        const db = new DatabaseSync(seeded.path);
        try {
          expect(countOf(db, "t_session_events")).toBe(seeded.counts.bridges - 6);
        } finally {
          db.close();
        }
      } finally {
        await backend.close();
      }

      // 读出来：子会话的 7 条 = 父会话前 6 条 + 自己那条继承标记（逐条相同）。
      const mounted = await mount({ config: { type: "sqlite", path: seeded.path } });
      try {
        const parent = await mounted.persistence.load(SessionId("p"));
        const child = await mounted.persistence.load(SessionId("c"));
        expect(child.events.map((event) => event.seq)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        expect(child.events.slice(0, 6)).toEqual(parent.events.slice(0, 6));
      } finally {
        await mounted.dispose();
      }
    } finally {
      await rm(join(seeded.path, ".."), { recursive: true, force: true });
    }
  });

  test("真正的入口：点「数据整理」（organize）就搬完并写版本 4", async () => {
    const seeded = await seedV3();
    try {
      const mounted = await mount({ config: { type: "sqlite", path: seeded.path } });
      try {
        const report = await asRdbStore(mounted.persistence).organize();
        expect(report.rebuiltSessions, "整理把派生统计也重建了").toBeGreaterThanOrEqual(2);
      } finally {
        await mounted.dispose();
      }
      const db = new DatabaseSync(seeded.path);
      try {
        expect(userVersionOf(seeded.path), "版本 4").toBe(4);
        const names = db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all()
          .map((row) => String(row["name"]));
        expect(names).not.toContain("t_storage_records");
        // 整理一条龙：旧 fork 认回来（继承行）→ 当场物化（前缀补成子会话自己的桥接行）→ 继承行消失。
        expect(countOf(db, "t_session_inheritance"), "物化之后不再留继承行").toBe(0);
        expect(
          numberOf(
            db
              .prepare("SELECT COUNT(*) AS n FROM \"t_session_events\" WHERE f_session_id = 'c'")
              .get(),
            "n",
          ),
          "子会话自己拥有整段前缀（6 条前缀 + 1 条尾巴）",
        ).toBe(7);
        // 父的遗留桥接行被收掉（父会话行还在，所以留着；这里父还在 → 不该被收）。
        expect(
          numberOf(
            db
              .prepare("SELECT COUNT(*) AS n FROM \"t_session_events\" WHERE f_session_id = 'p'")
              .get(),
            "n",
          ),
          "父会话的桥接行因为会话行还在而留着",
        ).toBe(12);
      } finally {
        db.close();
      }
    } finally {
      await rm(join(seeded.path, ".."), { recursive: true, force: true });
    }
  });

  test("旧表还有行、新形状却是空的：收尾拒绝删表（不静默丢数据）", async () => {
    const seeded = await seedV3();
    try {
      // 绕开打开路径直接跑收尾：打开路径会先把域数据搬好，造不出「搬移没跑」的库。
      // 这里要钉的是收尾自己的守卫：旧表有行、新形状是空的时候必须拒绝删表。
      const database = await openDatabase({ dialect: "sqlite", path: seeded.path });
      try {
        await expect(
          database.transaction(async (tx) => await dropLegacyTables(tx)),
        ).rejects.toThrow(/搬移没跑完/);
      } finally {
        await database.close();
      }
      // 回滚 + 不记账：旧表还在，版本仍是 3。
      const db = new DatabaseSync(seeded.path);
      try {
        const names = db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all()
          .map((row) => String(row["name"]));
        expect(names).toContain("t_storage_records");
        expect(userVersionOf(seeded.path)).toBe(3);
      } finally {
        db.close();
      }
    } finally {
      await rm(join(seeded.path, ".."), { recursive: true, force: true });
    }
  });

  // 真机回归（6.2 GB 副本上 organize 曾在这里误报）：`t_storage_units → units` 这一对。
  // 目标行数必须**实时查**——`auditCounts` 里没有 `units` 这个键，从键里取会永远是 0。
  test("t_storage_units 有行、units 也有行：收尾不误报，照常删表写版本 4", async () => {
    const path = await seedUnitsCase({ migrated: true });
    try {
      const database = await openDatabase({ dialect: "sqlite", path });
      try {
        await database.transaction(async (tx) => await dropLegacyTables(tx));
      } finally {
        await database.close();
      }
      const db = new DatabaseSync(path);
      try {
        const names = db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all()
          .map((row) => String(row["name"]));
        expect(names, "旧表删掉了").not.toContain("t_storage_units");
        expect(countOf(db, "units"), "版本戳一行不少").toBe(1);
        expect(userVersionOf(path)).toBe(4);
      } finally {
        db.close();
      }
    } finally {
      await rm(join(path, ".."), { recursive: true, force: true });
    }
  });

  test("t_storage_units 有行、units 空的：收尾报出表名并回滚（不静默丢数据）", async () => {
    const path = await seedUnitsCase({ migrated: false });
    try {
      const database = await openDatabase({ dialect: "sqlite", path });
      try {
        await expect(
          database.transaction(async (tx) => await dropLegacyTables(tx)),
        ).rejects.toThrow(/t_storage_units.*units 空的/s);
      } finally {
        await database.close();
      }
      const db = new DatabaseSync(path);
      try {
        expect(countOf(db, "t_storage_units"), "旧表还在（事务回滚）").toBe(1);
        expect(userVersionOf(path), "不记账、不改版本").toBe(3);
      } finally {
        db.close();
      }
    } finally {
      await rm(join(path, ".."), { recursive: true, force: true });
    }
  });

  test("迁移之后再打开：结构对齐不再报 orphan（旧表在同一次打开里删掉了）", async () => {
    const seeded = await seedV3();
    try {
      const backend = await open(seeded.path);
      await backend.close();

      const warnings: string[] = [];
      const reopened = await open(seeded.path, (message) => warnings.push(message));
      try {
        // 迁移已记账：库里不该再有「有表、catalog 没有」的名字，也不该有漂移。
        expect(warnings.filter((message) => message.includes("t_cua_permissions"))).toEqual([]);
        expect(warnings.filter((message) => message.includes("漂移"))).toEqual([]);
      } finally {
        await reopened.close();
      }
    } finally {
      await rm(join(seeded.path, ".."), { recursive: true, force: true });
    }
  });

  test("账本抹掉后再打开：迁移重跑不产生重复行", async () => {
    const seeded = await seedV3();
    try {
      const backend = await open(seeded.path);
      await backend.close();
      const db = new DatabaseSync(seeded.path);
      const once = {
        bridges: countOf(db, "t_session_events"),
        inheritance: countOf(db, "t_session_inheritance"),
        turns: countOf(db, "t_session_turns"),
      };
      const domainRows = domainRowCount(db);
      // 模拟「跑到一半就停了」：账本被抹掉，重跑会再执行一遍全部迁移。
      db.exec("DELETE FROM t_schema_migrations");
      db.close();

      const again = await open(seeded.path);
      await again.close();

      const check = new DatabaseSync(seeded.path);
      try {
        expect({
          bridges: countOf(check, "t_session_events"),
          inheritance: countOf(check, "t_session_inheritance"),
          turns: countOf(check, "t_session_turns"),
        }).toEqual(once);
        expect(domainRowCount(check), "各域记录数不变").toBe(domainRows);
        expect(numberOf(check.prepare("PRAGMA user_version").get(), "user_version")).toBe(4);
        expect(
          numberOf(check.prepare("SELECT COUNT(*) AS n FROM t_schema_migrations").get(), "n"),
          "账本被重新记上（迁移确实又跑了一遍）",
        ).toBeGreaterThan(0);
      } finally {
        check.close();
      }
    } finally {
      await rm(join(seeded.path, ".."), { recursive: true, force: true });
    }
  });
});
