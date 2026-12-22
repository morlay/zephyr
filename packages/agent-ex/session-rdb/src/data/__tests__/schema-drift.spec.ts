// 打开库时如何消费结构漂移：库里有、catalog 没有的表（以及改列这类要人决定的差异）只报告不自动修——
// 记一条汇总 warn，不阻塞打开，也不改写库；可自动修的漂移当场修好，不进 warn。
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openRdbBackend } from "@morlay/session-rdb";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { makeRoot, removeRoot } from "../../__tests__/support/host.ts";
import { rowsOf, textOf } from "../../__tests__/support/sqlite.ts";

// 一份已初始化的库（建表 / 迁移 / 身份都已落库），返回库文件路径。
async function freshDatabase(): Promise<string> {
  const root = await makeRoot();
  onTestFinished(() => removeRoot(root));
  const path = join(root, "sessions.sqlite");
  const backend = await openRdbBackend({
    type: "sqlite",
    path,
    journalMode: "wal",
    busyTimeout: 5000,
  });
  await backend.close();
  return path;
}

// warn 是打开库这一层的对外端口（这一层不认识 logger）：装配把它接到日志面，判据自己收。
function captureWarnings(): string[] {
  return [];
}

// 只看漂移：打开库还会提示「数据迁移待执行」（结构重建不在启动路径上），那不是漂移。
function driftWarnings(warnings: readonly string[]): string[] {
  return warnings.filter((line) => !line.includes("数据迁移待执行"));
}

function tableNames(sqlite: DatabaseSync): string[] {
  // 逐行按列名读（`textOf`）：列名改过或列没了，报错点落在那一次读上，不是一条 `undefined` 的断言。
  const rows = rowsOf(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all());
  return rows.map((row) => textOf(row, "name")).sort();
}

function indexSql(sqlite: DatabaseSync, index: string): string {
  const rows = rowsOf(
    sqlite.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?").all(index),
  );
  return rows.map((row) => textOf(row, "sql")).join("\n");
}

describe("打开库时的结构漂移", () => {
  test("库里有、catalog 没有的表：打开后一条汇总 warn（列出表名、只报告不自动修），表与结构原样还在", async () => {
    const path = await freshDatabase();
    // 库里有、catalog 没有的表：删掉表定义（或绕过迁移直接删账本）之后就会这样。
    const writer = new DatabaseSync(path);
    writer.exec('CREATE TABLE "t_legacy_orphan" ("f_id" TEXT NOT NULL)');
    writer.exec('CREATE TABLE "t_zzz_orphan" ("f_id" TEXT NOT NULL)');
    writer.prepare('INSERT INTO "t_legacy_orphan" ("f_id") VALUES (?)').run("kept");
    const before = tableNames(writer);
    writer.close();

    const warnings = captureWarnings();
    const backend = await openRdbBackend({
      type: "sqlite",
      path,
      journalMode: "wal",
      busyTimeout: 5000,
      warn: (message) => warnings.push(message),
    });
    await backend.close();

    // 一条汇总，不是每条一条：表名与「只报告不自动修」都在里面。
    // 只看**漂移**那条：打开库还会提示「离线迁移待办」（结构重建不在启动路径上），那是另一件事。
    const drift = driftWarnings(warnings);
    expect(drift).toHaveLength(1);
    expect(drift[0]).toContain("t_legacy_orphan");
    expect(drift[0]).toContain("t_zzz_orphan");
    expect(drift[0]).toContain("只报告不自动修");

    // 只报告：库没被改写（表清单不变、孤儿表里的行还在）。
    const reader = new DatabaseSync(path);
    try {
      expect(tableNames(reader)).toEqual(before);
      expect(reader.prepare('SELECT "f_id" FROM "t_legacy_orphan"').all()).toEqual([
        { f_id: "kept" },
      ]);
    } finally {
      reader.close();
    }
  });

  test("域表不算漂移：u_<unit>_<table> 且 unit 在 units 里有行就不报；手工建的 u_* 表照报", async () => {
    const path = await freshDatabase();
    const writer = new DatabaseSync(path);
    try {
      // 域表的落法（生产顺序：先盖版本戳，再由域声明建表，见 `RdbStorageBackend.openUnit`）。
      writer.prepare("INSERT INTO units (name, version) VALUES (?, ?)").run("workspace", 2);
      writer.exec(
        'CREATE TABLE "u_workspace_workspaces" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL)',
      );
      // 名字带同一个前缀、但 units 里没有对应 unit 的表：别人手工建的，照旧要报给人看。
      writer.exec('CREATE TABLE "u_manual_probe" ("f_id" TEXT NOT NULL)');
    } finally {
      writer.close();
    }

    const warnings = captureWarnings();
    const backend = await openRdbBackend({
      type: "sqlite",
      path,
      journalMode: "wal",
      busyTimeout: 5000,
      warn: (message) => warnings.push(message),
    });
    await backend.close();

    // 域表是按域声明建的（结构对齐的一部分）：不报。手工表仍进那条汇总 warn，且点名是它。
    const drift = driftWarnings(warnings);
    expect(drift).toHaveLength(1);
    expect(drift[0]).toContain("u_manual_probe");
    expect(drift[0]).not.toContain("u_workspace_workspaces");
  });

  test("可自动修的漂移不进 warn：同名索引被改过，打开时重建回定义的样子", async () => {
    const path = await freshDatabase();
    const writer = new DatabaseSync(path);
    writer.exec('DROP INDEX "idx_sessions_title"');
    writer.exec('CREATE INDEX "idx_sessions_title" ON "t_sessions" ("f_cwd")');
    writer.close();

    const warnings = captureWarnings();
    const backend = await openRdbBackend({
      type: "sqlite",
      path,
      journalMode: "wal",
      busyTimeout: 5000,
      warn: (message) => warnings.push(message),
    });
    await backend.close();

    // 自动修好了（不需要人决定）：不告警（离线迁移待办那条不算漂移）。
    expect(driftWarnings(warnings)).toEqual([]);
    const reader = new DatabaseSync(path);
    try {
      expect(indexSql(reader, "idx_sessions_title")).toContain('"f_title_lower"');
    } finally {
      reader.close();
    }
  });
});
