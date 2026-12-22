// L4：真 PostgreSQL（TEST_PG_URL 门控）。三条——前缀段的查询计划、结构化过滤的结果、
// 批量删除的逐条结算——在 PG 上也成立。
//
// 日常回归不跑（容器不在时整组 skip）：本包其余用例只覆盖 SQLite，方言差异由 zephyr-rdb 自己守。
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { openRdbBackend } from "@morlay/session-rdb";
import { createPostgresTestDatabase } from "@morlay/zephyr-rdb/testing";
import { concat, E, fragment } from "@morlay/zephyr-rdb";
import { describe, expect, storedEventOf, test } from "@morlay/session-rdb/testing";
import { mount } from "../../__tests__/support/base.ts";
import { sessionRowsCondition, type SessionRowsColumns } from "../../data/store/rows-query.ts";

// 查询计划与 L2 的 SQLite 用例同一组列引用：两边跑的是同一个条件构造器的产物。
const columns: SessionRowsColumns = {
  title: E.column("f_title"),
  origin: E.column("f_origin"),
  archivedAt: E.column("f_archived_at"),
  lastEventAt: E.column("f_last_event_at"),
  createdAt: E.column("f_created_at"),
};

const pgUrl = process.env["TEST_PG_URL"];

// 一条带标题的日志：标题列只从 session/title 事件折出来。
function titledLog(title: string, id: string): SessionEvent[] {
  const log = turnLog(0, 1, { users: [{ id: id + "-u", text: title }] });
  return [
    ...log,
    // 造的是**盘上形状**的事件：走同一个守卫（`storedEventOf`），不靠断言把对象硬转成事件。
    storedEventOf({
      type: "session/title",
      seq: log.length,
      time: log.length,
      data: { title, messageSeqs: [], source: "auto" },
    }),
  ];
}

// `pgUrl` 是 `string | undefined`：`skipIf` 要布尔，所以在这里显式判一次（`!pgUrl` 是隐式真值判断）。
const pgConfigured = typeof pgUrl === "string" && pgUrl !== "";

describe.skipIf(!pgConfigured)("L4 PostgreSQL：搜索、过滤与批量删除", () => {
  test("前缀段在 PG 上跑的是 lower(f_title) 的表达式（是否被 LIKE 采用随 collation，不在这里下断言）", async () => {
    const testDatabase = await createPostgresTestDatabase();
    const mounted = await mount({
      config: { type: "postgres", connectionString: testDatabase.connectionString },
    });
    const planner = await openRdbBackend({
      type: "postgres",
      connectionString: testDatabase.connectionString,
    });
    try {
      const handle = await mounted.persistence.create(meta("pg-indexed"));
      await handle.append(turnLog(0, 1, { users: [{ id: "pg-u", text: "深水区报告" }] }));
      await handle.close();

      // 跑的是产品路径的**同一个条件片段**（PG 是 like(lower(f_title), 'x%')），不是另写一条原生 SQL
      //——否则测不到「真的跑在产品上的语句」。`idx_sessions_title` 是 `lower(f_title)` 的表达式索引；
      // 前缀条件能否走上它取决于 PG 的 collation（LIKE 的前缀只用 C/POSIX 或 text_pattern_ops 的索引）。
      const condition = sessionRowsCondition(columns, { query: "深水" }, "prefix");
      if (condition === undefined) throw new Error("条件没有构造出来");
      const rows = await planner.database.transaction(async (tx) => {
        // 关掉顺序扫描：规划器被迫优先考虑索引路径，能用索引就会用。
        await tx.run(fragment("SET LOCAL enable_seqscan = off"));
        return await tx.read<Record<string, string>>(
          concat(["EXPLAIN SELECT * FROM t_sessions WHERE", condition]),
        );
      });
      const plan = rows.map((row) => Object.values(row).join(" ")).join("\n");
      expect(plan).toContain("lower(f_title)");
    } finally {
      await planner.close();
      await mounted.dispose();
      await testDatabase.drop();
    }
  });

  test("rows 的两段式搜索与归档过滤在 PG 上给出同样的结果", async () => {
    const testDatabase = await createPostgresTestDatabase();
    const mounted = await mount({
      config: { type: "postgres", connectionString: testDatabase.connectionString },
    });
    const writer = await openRdbBackend({
      type: "postgres",
      connectionString: testDatabase.connectionString,
    });
    try {
      const store = asRdbStore(mounted.persistence);
      const first = await mounted.persistence.create(meta("pg-deep"));
      await first.append(titledLog("深水区报告", "pg-deep"));
      await first.close();
      const second = await mounted.persistence.create(meta("pg-kept"));
      await second.append(titledLog("另一份报告", "pg-kept"));
      await second.close();

      // 搜索断言在归档之前：默认 `archived` 是 unarchived（已归档的 `pg-deep` 不进结果）。
      const prefix = await store.listRows({ query: "深水" });
      expect(prefix.items.map((row) => row.sessionId)).toEqual(["pg-deep"]);
      expect(prefix.searchStage).toBe("prefix");
      const contains = await store.listRows({ query: "水区" });
      expect(contains.items.map((row) => row.sessionId)).toEqual(["pg-deep"]);
      expect(contains.searchStage).toBe("contains");
      await writer.database.run(
        fragment('UPDATE "t_sessions" SET "f_archived_at" = 1 WHERE "f_session_id" = ?', [
          "pg-deep",
        ]),
      );
      expect(
        (await store.listRows({ archived: "only" })).items.map((row) => row.sessionId),
      ).toEqual(["pg-deep"]);
      expect(
        (await store.listRows({ archived: "unarchived" })).items.map((row) => row.sessionId),
      ).toEqual(["pg-kept"]);
    } finally {
      await writer.close();
      await mounted.dispose();
      await testDatabase.drop();
    }
  });

  test("bulkDelete 在 PG 上逐条结算，整批不回滚", async () => {
    const testDatabase = await createPostgresTestDatabase();
    const mounted = await mount({
      config: { type: "postgres", connectionString: testDatabase.connectionString },
    });
    const writer = await openRdbBackend({
      type: "postgres",
      connectionString: testDatabase.connectionString,
    });
    try {
      const store = asRdbStore(mounted.persistence);
      for (const id of ["pg-bulk-a", "pg-bulk-b"]) {
        const handle = await mounted.persistence.create(meta(id));
        await handle.append(turnLog(0, 1));
        await handle.close();
      }
      const kept = await mounted.persistence.create(meta("pg-bulk-kept"));
      await kept.append(turnLog(0, 1));
      await kept.close();
      await writer.database.run(
        fragment('UPDATE "t_sessions" SET "f_archived_at" = 1 WHERE "f_session_id" IN (?, ?)', [
          "pg-bulk-a",
          "pg-bulk-b",
        ]),
      );

      const result = await store.bulkDelete(["pg-bulk-a", "pg-bulk-b", "pg-bulk-kept", "absent"]);
      expect(result.items).toEqual([
        { sessionId: "pg-bulk-a", ok: true },
        { sessionId: "pg-bulk-b", ok: true },
        { sessionId: "pg-bulk-kept", ok: false, code: "SESSION_NOT_ARCHIVED" },
        { sessionId: "absent", ok: false, code: "SESSION_NOT_FOUND" },
      ]);
      expect((await store.listRows({ limit: 10 })).items.map((row) => row.sessionId)).toEqual([
        "pg-bulk-kept",
      ]);
    } finally {
      await writer.close();
      await mounted.dispose();
      await testDatabase.drop();
    }
  });

  test("locateEvents 的 LIKE 在 PG 上给出与 SQLite 同样的命中与片段", async () => {
    const testDatabase = await createPostgresTestDatabase();
    const mounted = await mount({
      config: { type: "postgres", connectionString: testDatabase.connectionString },
    });
    try {
      const store = asRdbStore(mounted.persistence);
      const handle = await mounted.persistence.create(meta("pg-locate"));
      await handle.append(turnLog(0, 1, { users: [{ id: "pg-locate-u", text: "深水区报告" }] }));
      await handle.close();

      const hits = await store.locateEvents("pg-locate", { text: "深水区" });

      expect(hits.items.map((item) => item.seq)).toEqual([2, 3]);
      expect(hits.items[0]?.snippet).toContain("深水区");
      expect(hits.total).toBe(2);
      // 窗口边界在 PG 上同样越界即报码。
      await expect(store.locateEvents("pg-locate", { toSeq: 99 })).rejects.toMatchObject({
        code: "SESSION_QUERY_INVALID_WINDOW",
      });
    } finally {
      await mounted.dispose();
      await testDatabase.drop();
    }
  });
});
