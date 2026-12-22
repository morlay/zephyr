// 会话行查询的判据：两段式搜索顺序、过滤条件进同一个 WHERE、分页夹取（L1，纯函数与 SQL 渲染），
// 以及真装配 + 真库上的前缀段走索引、过滤下推与两段式回退（L2）。
import { join } from "node:path";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { meta, oneTurnLog, titleEvent, turnLog, twoTurnLog } from "@morlay/dsh-session/testing";
import { openRdbBackend } from "@morlay/session-rdb";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { E, render } from "@morlay/zephyr-rdb";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import {
  pageWindow,
  sessionRowsCondition,
  sessionRowsSearchStages,
  type SessionRowsColumns,
} from "../../data/store/rows-query.ts";
import { startHarness, type Harness } from "../../__tests__/support/host.ts";
import { openInitializedSqlite, rowsOf, textOf } from "../../__tests__/support/sqlite.ts";

const columns: SessionRowsColumns = {
  titleLower: E.column("f_title_lower"),
  origin: E.column("f_origin"),
  archivedAt: E.column("f_archived_at"),
  lastEventAt: E.column("f_last_event_at"),
  createdAt: E.column("f_created_at"),
};

function rendered(condition: ReturnType<typeof sessionRowsCondition>) {
  if (condition === undefined) throw new Error("条件没有构造出来");
  return render(condition, "sqlite");
}

describe("L1 会话行查询的条件构造", () => {
  test("两段式匹配顺序：先前缀（范围比较）再全文（LIKE），两段都折过大小写", () => {
    expect(sessionRowsSearchStages("报告")).toEqual(["prefix", "contains"]);
    expect(sessionRowsSearchStages("  ")).toEqual([]);

    const prefix = rendered(sessionRowsCondition(columns, { query: "报告" }, "prefix"));
    expect(prefix.text).toContain('"f_title_lower" >=');
    expect(prefix.text).toContain('"f_title_lower" <');
    expect(prefix.params).toEqual(["报告", "报告\u{10ffff}"]);

    const contains = rendered(sessionRowsCondition(columns, { query: "报告" }, "contains"));
    expect(contains.text).toContain('"f_title_lower" LIKE');
    expect(contains.params).toEqual(["%报告%"]);
  });

  test("时间 / 来源 / 归档三条件进同一个 WHERE", () => {
    const sql = rendered(
      sessionRowsCondition(columns, {
        updatedAfter: 1_000,
        updatedBefore: 2_000,
        origin: "subagent",
        archived: "only",
      }),
    );

    // 时间口径与列表的 updatedAt 同一列：最后活动时间，没有事件时回落创建时间。
    expect(sql.text).toContain('"f_last_event_at"');
    expect(sql.text).toContain('"f_created_at"');
    expect(sql.text).toContain('"f_origin"');
    expect(sql.text).toContain('"f_archived_at"');
    // 三条件的参数都在同一个条件里（顺序固定：时间 → 来源 → 归档 → 搜索）。
    expect(sql.params).toEqual([1_000, 2_000, "subagent"]);
  });

  test("分页参数：默认一页、上限 200、页码从 0 起", () => {
    expect(pageWindow({})).toEqual({ limit: 20, offset: 0 });
    expect(pageWindow({ limit: 0, offset: -5 })).toEqual({ limit: 20, offset: 0 });
    expect(pageWindow({ limit: 500, offset: 40 })).toEqual({ limit: 200, offset: 40 });
    expect(pageWindow({ limit: 12.5, offset: 1.5 })).toEqual({ limit: 20, offset: 0 });
  });
});

async function start(): Promise<Harness> {
  const harness = await startHarness();
  onTestFinished(() => harness.dispose());
  return harness;
}

// 标题来自第一条用户消息：给每个会话一份不一样的文本，搜索才有区分度。
async function seedTitled(harness: Harness, id: string, title: string): Promise<void> {
  const handle = await harness.app.get(SessionPersistence).create(meta(id));
  const log = turnLog(0, 1, { users: [{ id: id + "-u", text: title }] });
  // 标题是日志里的事件（写路径只从 session/title 折列）：给会话一条，列表才有可搜的 f_title。
  await handle.append([...log, titleEvent(log.length, title)]);
  await handle.close();
}

async function seedLog(harness: Harness, id: string, log: ReturnType<typeof oneTurnLog>) {
  const handle = await harness.app.get(SessionPersistence).create(meta(id));
  await handle.append(log);
  await handle.close();
}

async function openSqlite(harness: Harness) {
  return await openInitializedSqlite(join(harness.root, "sessions", "sessions.sqlite"), "wal");
}

describe("L2 会话行查询（真装配 + 真库）", () => {
  test("前缀段走索引 idx_sessions_title（列 f_title_lower）", async () => {
    const harness = await start();
    await seedTitled(harness, "indexed", "深水区报告");
    const sqlite = await openSqlite(harness);
    try {
      const sql = rendered(
        sessionRowsCondition(columns, { query: "深水", archived: "all" }, "prefix"),
      );
      const plan = sqlite
        .prepare("EXPLAIN QUERY PLAN SELECT * FROM t_sessions WHERE " + sql.text)
        .all(...sql.params.map((value) => String(value)));
      const details = rowsOf(plan)
        .map((row) => textOf(row, "detail"))
        .join("\n");
      // 前缀段与全文段比同一个写时归一的列（大小写不敏感是产品口径）；idx_sessions_title 建在
      // f_title_lower 上，所以前缀段的范围条件能走上它（全文段 %x% 仍是扫表）。
      expect(details).toMatch(/SEARCH t_sessions USING (?:COVERING )?INDEX idx_sessions_title/u);
    } finally {
      sqlite.close();
    }
  });

  test("写时归一：标题的搜索键是小写，展示原文保持原样", async () => {
    const harness = await start();
    await seedTitled(harness, "report-a", "Report A");
    const sqlite = await openSqlite(harness);
    try {
      const row = sqlite
        .prepare("SELECT f_title, f_title_lower FROM t_sessions WHERE f_session_id = ?")
        .get("report-a");
      expect(textOf(row, "f_title")).toBe("Report A");
      expect(textOf(row, "f_title_lower")).toBe("report a");
    } finally {
      sqlite.close();
    }
  });

  test("老库打开时回填标题搜索键（幂等，账本记过就不重跑）", async () => {
    const harness = await start();
    await seedTitled(harness, "legacy-title", "Report A");
    const path = join(harness.root, "sessions", "sessions.sqlite");
    const writer = await openSqlite(harness);
    try {
      // 老库的样子：列已由结构对齐加上（空值），账本里没有这条迁移。
      writer.exec("UPDATE t_sessions SET f_title_lower = NULL WHERE f_session_id = 'legacy-title'");
      writer.exec("DELETE FROM t_schema_migrations WHERE f_id = '20261222-title-lower-backfill'");
    } finally {
      writer.close();
    }

    const reopen = await openRdbBackend({
      type: "sqlite",
      path,
      journalMode: "wal",
      busyTimeout: 5000,
    });
    await reopen.close();

    const reader = await openSqlite(harness);
    try {
      const row = reader
        .prepare("SELECT f_title_lower FROM t_sessions WHERE f_session_id = ?")
        .get("legacy-title");
      expect(textOf(row, "f_title_lower")).toBe("report a");
    } finally {
      reader.close();
    }

    // 回填之后搜索能命中（全文段用上搜索键）。
    const store = asRdbStore(harness.app.get(SessionPersistence));
    expect((await store.listRows({ query: "REPORT" })).items.map((r) => r.sessionId)).toEqual([
      "legacy-title",
    ]);
  });

  test("前缀搜不到自动退全文：中段词命中且标出走的哪一段", async () => {
    const harness = await start();
    await seedTitled(harness, "deep-water", "深水区报告");
    const store = asRdbStore(harness.app.get(SessionPersistence));

    const prefix = await store.listRows({ query: "深水" });
    expect(prefix.items.map((item) => item.sessionId)).toEqual(["deep-water"]);
    expect(prefix.searchStage).toBe("prefix");

    const contains = await store.listRows({ query: "水区" });
    expect(contains.items.map((item) => item.sessionId)).toEqual(["deep-water"]);
    expect(contains.searchStage).toBe("contains");
  });

  test("rows 的时间 / 来源 / 归档过滤进 WHERE，三条件是 AND", async () => {
    const harness = await start();
    await seedLog(harness, "newer", twoTurnLog());
    await seedLog(harness, "older", oneTurnLog());
    const sqlite = await openSqlite(harness);
    try {
      sqlite.exec("UPDATE t_sessions SET f_origin = 'subagent' WHERE f_session_id = 'older'");
      sqlite.exec("UPDATE t_sessions SET f_archived_at = 1 WHERE f_session_id = 'newer'");
    } finally {
      sqlite.close();
    }
    const store = asRdbStore(harness.app.get(SessionPersistence));

    // 默认不返回已归档（`newer` 行上已归档）；显式 `all` 才看到它。
    expect((await store.listRows({ updatedAfter: 6 })).items.map((row) => row.sessionId)).toEqual(
      [],
    );
    expect(
      (await store.listRows({ updatedAfter: 6, archived: "all" })).items.map(
        (row) => row.sessionId,
      ),
    ).toEqual(["newer"]);
    expect(
      (await store.listRows({ origin: "subagent" })).items.map((row) => row.sessionId),
    ).toEqual(["older"]);
    expect((await store.listRows({ archived: "only" })).items.map((row) => row.sessionId)).toEqual([
      "newer",
    ]);
    expect(
      (await store.listRows({ archived: "unarchived", includeSubagents: true })).items.map(
        (row) => row.sessionId,
      ),
    ).toEqual(["older"]);

    // 三个条件进同一个 WHERE：newer 已归档但不是子代理、older 是子代理但不在时间窗内。
    const combined = await store.listRows({
      updatedAfter: 6,
      origin: "subagent",
      archived: "only",
    });
    expect(combined.total).toBe(0);
  });

  test("rows 的分页参数决定取哪一页，总数是过滤后的总数", async () => {
    const harness = await start();
    await seedLog(harness, "page-a", oneTurnLog());
    await seedLog(harness, "page-b", twoTurnLog());
    await seedLog(harness, "page-c", oneTurnLog());
    const store = asRdbStore(harness.app.get(SessionPersistence));

    const page = await store.listRows({ limit: 1, offset: 1 });
    expect(page.total).toBe(3);
    expect(page.items).toHaveLength(1);
  });
});
