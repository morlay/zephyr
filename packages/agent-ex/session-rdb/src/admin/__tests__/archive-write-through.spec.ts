// 归档的写穿（L2：真装配 + 真库 + 真接口）：workspace 域的归档集合是**唯一**的真相，
// 它落 storage 域的 global，会话行的 `f_archived_at` 由 `syncSessionFlags` 跟着写。
//
// 判据落在会话行上：列表的归档过滤（`archived: only | unarchived`）与删除守卫读的都是会话行，
// 所以「归档集合里有它」必须等价于「行上有标记」——这是页面归档按钮与批量归档靠的那条链路。
import { join } from "node:path";
import { SessionQuery, SessionId } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { SessionQueryRdb } from "@morlay/session-rdb";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { implOf } from "../../__tests__/support/impl.ts";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { startHarness, type Harness } from "../../__tests__/support/host.ts";
import { openInitializedSqlite } from "../../__tests__/support/sqlite.ts";

async function start(): Promise<Harness> {
  const harness = await startHarness();
  onTestFinished(() => harness.dispose());
  return harness;
}

async function seed(harness: Harness, id: string): Promise<void> {
  const handle = await harness.app.get(SessionPersistence).create(meta(id, "/work"));
  await handle.append(turnLog(0, 1));
  await handle.close();
}

describe("L2 归档写穿", () => {
  test("归档集合一写：行的归档标记、列表过滤与删除守卫同时生效", async () => {
    const harness = await start();
    await seed(harness, "arch-a");
    await seed(harness, "arch-b");
    const store = asRdbStore(harness.app.get(SessionPersistence));
    const repository = await store.storageRepository();

    // 只写 workspace 域的 global（没碰会话表）：写穿要把标记落到会话行上。
    // `writeDomainGlobal` 收的就是 `unknown`（存进去的是 JSON），所以这里直接给那份文档，不用断言。
    await repository.writeDomainGlobal("workspace", {
      initialized: true,
      workspaceIds: [],
      archivedSessionIds: ["arch-a"],
      pinnedSessionIds: [],
    });

    expect((await store.listRows({ archived: "only" })).items.map((row) => row.sessionId)).toEqual([
      "arch-a",
    ]);
    expect(
      (await store.listRows({ archived: "unarchived" })).items.map((row) => row.sessionId),
    ).toEqual(["arch-b"]);
    expect([...(await store.archivedSessionIds())]).toEqual(["arch-a"]);

    // 删除守卫读的是同一份标记：未归档的拒绝（带码），已归档的放行。
    await expect(store.deleteSession("arch-b")).rejects.toMatchObject({
      code: "SESSION_NOT_ARCHIVED",
    });
    await store.deleteSession("arch-a");
    expect(await store.headerOf("arch-a")).toBeUndefined();
  });

  test("session/list 按会话行过滤已归档（含 live）；管理面 listRows 照旧返回", async () => {
    const harness = await start();
    await seed(harness, "row-arch-persisted");
    await seed(harness, "row-arch-visible");
    const liveId = SessionId("row-arch-live");
    await harness.createSession(liveId, { meta: meta("row-arch-live", "/work") });
    // 只在会话行上打归档标记（不经 workspace 域状态）：列表过滤按行口径。
    const sqlite = await openInitializedSqlite(
      join(harness.root, "sessions", "sessions.sqlite"),
      "wal",
    );
    sqlite.exec(
      "UPDATE t_sessions SET f_archived_at = 1 WHERE f_session_id IN ('row-arch-persisted', 'row-arch-live')",
    );

    const query = implOf(SessionQueryRdb, harness.app.get(SessionQuery), "sessionQuery");
    // 缺省全量（含归档）；归档过滤由 filter 表达（session-controller.list() 传 { topLevel: true, archived: "unarchived" }）。
    const every = (await query.listSessions()).map((record) => String(record.header.id));
    expect(every).toContain("row-arch-visible");
    expect(every).toContain("row-arch-persisted");
    expect(every).toContain("row-arch-live");
    const listed = (
      await query.listSessions(undefined, { topLevel: true, archived: "unarchived" })
    ).map((record) => String(record.header.id));
    expect(listed).toContain("row-arch-visible");
    expect(listed).not.toContain("row-arch-persisted");
    expect(listed).not.toContain("row-arch-live");
    const only = (await query.listSessions(undefined, { archived: "only" })).map((record) =>
      String(record.header.id),
    );
    expect(only).toContain("row-arch-persisted");
    expect(only).toContain("row-arch-live");
    expect(only).not.toContain("row-arch-visible");

    // 管理面 GET /sessions：未传 archived 默认不返回已归档（等价 unarchived）；显式 all 才全量。
    const store = asRdbStore(harness.app.get(SessionPersistence));
    const rows = (await store.listRows()).items.map((row) => row.sessionId);
    expect(rows).toContain("row-arch-visible");
    expect(rows).not.toContain("row-arch-persisted");
    expect(rows).not.toContain("row-arch-live");
    const all = (await store.listRows({ archived: "all" })).items.map((row) => row.sessionId);
    expect(all).toContain("row-arch-persisted");
    expect(all).toContain("row-arch-live");
    expect(all).toContain("row-arch-visible");
  });
});
