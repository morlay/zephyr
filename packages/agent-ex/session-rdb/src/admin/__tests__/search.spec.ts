// `sessionSearch` 那一行（`SessionSearchRdb`）：整包装配起，读本包自己的会话库检索。
//
// 钉的是契约语义：错误码、字段口径、排序、高亮 span、hasMore / complete、scope 与范围过滤。
import { onTestFinished } from "vitest";
import { E } from "@morlay/zephyr-rdb";
import { events } from "../../data/entities/index.ts";
import { SessionId, SessionSearch, SessionSeq } from "@morlay/dsh-session/contract";
import { titleEvent, turnLog, meta } from "@morlay/dsh-session/testing";
import { SessionSearchRdb } from "@morlay/session-rdb";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { implOf, rdbOf } from "../../__tests__/support/impl.ts";
import { startHarness, type Harness } from "../../__tests__/support/host.ts";

/** 一份整包装配 + 那一行的服务（装配里 `provideBetterSessionServer` 已含本行）。 */
async function harness(): Promise<{
  readonly search: SessionSearch;
  readonly assembled: Harness;
  readonly dispose: () => Promise<void>;
}> {
  const assembled = await startHarness();
  const search = implOf(SessionSearchRdb, assembled.app.get(SessionSearch), "sessionSearch");
  return { search, assembled, dispose: () => assembled.dispose() };
}

/**
 * 两个会话：`alpha` 的标题与提问里有 needle，`beta` 没有；两个会话的提示词里都有 prompt。
 * 事件时间与 `turnLog` 一致（全是 0），所以范围过滤用 `createdAt` 与 `eventSeq` 钉。
 */
async function seeded(assembled: Harness): Promise<void> {
  const persistence = rdbOf(assembled.app);
  await persistence.createAndAppend({ ...meta("alpha", "/w/one"), createdAt: 2000 }, [
    ...turnLog(0, 1, { users: [{ id: "a-u1", text: "needle in prompt" }] }),
    titleEvent(6, "needle title"),
  ]);
  await persistence.createAndAppend({ ...meta("beta", "/w/two"), createdAt: 3000 }, [
    ...turnLog(0, 1, { users: [{ id: "b-u1", text: "other prompt" }] }),
    titleEvent(6, "beta title"),
  ]);
}

describe("session-rdb session search replacement", () => {
  test("serves ctx.sessionSearch from the rdb backend and reports capabilities", async () => {
    const { search, dispose } = await harness();
    onTestFinished(() => dispose());
    expect(search.capabilities()).toEqual({
      enabled: true,
      indexedFields: ["title", "prompt", "response", "thinking", "tool-call", "tool-result"],
      maxLimit: 100,
    });
  });

  test("跨会话检索：命中的会话带字段、摘要与高亮 span（title 权重压过 prompt）", async () => {
    const { search, assembled, dispose } = await harness();
    onTestFinished(() => dispose());
    await seeded(assembled);

    const frames = [];
    for await (const frame of search.stream({ query: "  needle  " })) frames.push(frame);

    expect(frames.map((frame) => frame.type)).toEqual(["matches", "done"]);
    const matches = frames[0];
    const done = frames[1];
    if (matches?.type !== "matches" || done?.type !== "done") throw new Error("帧顺序不对");
    expect(done.hasMore).toBe(false);
    expect(done.complete).toBe(true);
    expect(matches.items.map((hit) => String(hit.sessionId))).toEqual(["alpha"]);
    expect(matches.items[0]).toMatchObject({
      sessionId: SessionId("alpha"),
      title: "needle title",
      cwd: "/w/one",
      createdAt: 2000,
      match: {
        field: "title",
        seq: 6,
        time: 6,
        snippet: "needle title",
        highlights: [{ start: 0, end: 6 }],
      },
    });
  });

  test("跨会话跳过不支持的日志并标记不完整，单会话仍拒读", async () => {
    const { search, assembled, dispose } = await harness();
    onTestFinished(() => dispose());
    await seeded(assembled);
    const persistence = rdbOf(assembled.app);
    const table = events.table(persistence.backend.database);
    const row = (await persistence.readModel().getEventRows("alpha"))[0];
    if (row === undefined) throw new Error("缺少测试事件");
    await table.update(
      {
        f_type: "future/required",
        f_data: JSON.stringify({ type: "future/required", seq: 0, time: 0, data: {} }),
      },
      E.eq(table.f_event_id, row.fEventId),
    );

    const result = await search.search({ query: "prompt" });
    expect(result.items.map((hit) => hit.sessionId)).toEqual(["beta"]);
    expect(result).toMatchObject({ complete: false, hasMore: false });
    await expect(search.search({ query: "needle" })).resolves.toEqual({
      items: [],
      hasMore: false,
      complete: false,
    });
    await expect(
      search.searchSession({ sessionId: SessionId("alpha"), query: "prompt" }),
    ).rejects.toMatchObject({
      code: "SESSION_SEARCH_INDEX_FAILED",
      cause: { name: "SessionFormatUnsupportedError" },
    });
  });

  test("普通存储错误不会降级成不完整结果", async () => {
    const { search, assembled, dispose } = await harness();
    onTestFinished(() => dispose());
    await seeded(assembled);
    const reads = rdbOf(assembled.app).backend.reads;
    reads.getSession = async () => {
      throw new Error("storage unavailable");
    };
    await expect(search.search({ query: "prompt" })).rejects.toMatchObject({
      code: "SESSION_SEARCH_INDEX_FAILED",
    });
  });

  test("`preferContentExcerpt`：摘要取正文命中，排序不变", async () => {
    const { search, assembled, dispose } = await harness();
    onTestFinished(() => dispose());
    await seeded(assembled);

    const result = await search.search({ query: "needle" }, { preferContentExcerpt: true });

    expect(result.items.map((hit) => String(hit.sessionId))).toEqual(["alpha"]);
    expect(result.items[0]?.match).toMatchObject({
      field: "prompt",
      seq: 2,
      snippet: "needle in prompt",
      highlights: [{ start: 0, end: 6 }],
    });
  });

  test("limit 截断与 hasMore：命中两个会话时只发 limit 条", async () => {
    const { search, assembled, dispose } = await harness();
    onTestFinished(() => dispose());
    await seeded(assembled);

    const result = await search.search({ query: "prompt", limit: 1 });

    expect(result.items).toHaveLength(1);
    expect(result.hasMore).toBe(true);
    expect(result.complete).toBe(true);
  });

  test("workspace scope 按会话 cwd 精确匹配（空列表一条都不命中）", async () => {
    const { search, assembled, dispose } = await harness();
    onTestFinished(() => dispose());
    await seeded(assembled);

    const scoped = await search.search({
      query: "prompt",
      scope: { kind: "workspace", paths: ["/w/two"] },
    });
    expect(scoped.items.map((hit) => String(hit.sessionId))).toEqual(["beta"]);

    const empty = await search.search({
      query: "prompt",
      scope: { kind: "workspace", paths: [] },
    });
    expect(empty.items).toEqual([]);
    expect(empty.hasMore).toBe(false);
  });

  test("筛选下推：createdAt 区间与 eventSeq 区间", async () => {
    const { search, assembled, dispose } = await harness();
    onTestFinished(() => dispose());
    await seeded(assembled);

    const recent = await search.search({ query: "prompt", createdAt: { from: 3000 } });
    expect(recent.items.map((hit) => String(hit.sessionId))).toEqual(["beta"]);

    // 只允许 seq 2（两个会话的 user/message）：标题（seq 6）与回复（seq 3）都被范围挡掉。
    const narrow = await search.search({
      query: "prompt",
      eventSeq: { from: SessionSeq(2), to: SessionSeq(2) },
      includeSessionIds: [SessionId("alpha")],
    });
    expect(narrow.items.map((hit) => String(hit.sessionId))).toEqual(["alpha"]);
    expect(narrow.items[0]?.match).toMatchObject({ field: "prompt", seq: 2 });
    // 标题被范围挡在匹配之外，但命中里仍带会话的最新标题（上游 hit 的 `title` 与匹配无关）。
    expect(narrow.items[0]?.title).toBe("needle title");
  });

  test("fields 只搜请求的字段（只给 title 时正文命中不算）", async () => {
    const { search, assembled, dispose } = await harness();
    onTestFinished(() => dispose());
    await seeded(assembled);

    const titlesOnly = await search.search({ query: "needle", fields: ["title"] });
    expect(titlesOnly.items.map((hit) => hit.match.field)).toEqual(["title"]);

    const promptOnly = await search.search({ query: "needle", fields: ["prompt"] });
    expect(promptOnly.items.map((hit) => hit.match.field)).toEqual(["prompt"]);
  });

  test("searchSession：单会话命中按分排序（title 在前），带 cwd 与 hasMore", async () => {
    const { search, assembled, dispose } = await harness();
    onTestFinished(() => dispose());
    await seeded(assembled);

    const within = await search.searchSession({ sessionId: SessionId("alpha"), query: "needle" });

    expect(within.sessionId).toBe("alpha");
    expect(within.cwd).toBe("/w/one");
    expect(within.complete).toBe(true);
    expect(within.hasMore).toBe(false);
    expect(within.items.map((item) => item.field)).toEqual(["title", "prompt", "response"]);
    expect(within.items[0]).toMatchObject({
      field: "title",
      seq: 6,
      snippet: "needle title",
      highlights: [{ start: 0, end: 6 }],
    });

    const bounded = await search.searchSession({
      sessionId: SessionId("alpha"),
      query: "needle",
      limit: 1,
    });
    expect(bounded.items).toHaveLength(1);
    expect(bounded.hasMore).toBe(true);
  });

  test("错误码：空 query / NUL query / 非法 limit / 空 fields / 未知会话", async () => {
    const { search, assembled, dispose } = await harness();
    onTestFinished(() => dispose());
    await seeded(assembled);

    await expect(search.search({ query: "   " })).rejects.toMatchObject({
      code: "SESSION_SEARCH_INVALID_QUERY",
    });
    await expect(search.search({ query: "a\0b" })).rejects.toMatchObject({
      code: "SESSION_SEARCH_INVALID_QUERY",
    });
    await expect(search.search({ query: "needle", limit: 0 })).rejects.toMatchObject({
      code: "SESSION_SEARCH_INVALID_LIMIT",
    });
    await expect(search.search({ query: "needle", limit: 101 })).rejects.toMatchObject({
      code: "SESSION_SEARCH_INVALID_LIMIT",
    });
    await expect(search.search({ query: "needle", fields: [] })).rejects.toMatchObject({
      code: "SESSION_SEARCH_INVALID_FILTER",
    });
    await expect(
      search.searchSession({ sessionId: SessionId("missing"), query: "needle" }),
    ).rejects.toMatchObject({ code: "SESSION_SEARCH_SESSION_NOT_FOUND" });
  });
});
