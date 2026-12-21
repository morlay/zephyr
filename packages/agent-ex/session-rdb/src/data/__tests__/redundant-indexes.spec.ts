// 冗余索引清理：结构对齐（`planSchema`）只「增」不删，历史版本多加的第二份索引得有人收掉。
//
// 判据落在**库里的索引集合**上（`sqlite_master`），不判函数被调过：删对了才叫生效。
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openRdbBackend } from "@morlay/session-rdb";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { makeRoot, removeRoot } from "../../__tests__/support/host.ts";
import { rowsOf, textOf } from "../../__tests__/support/sqlite.ts";

// 一份已初始化的库（建表 / 迁移 / 身份都已落库）。
async function freshDatabase(): Promise<string> {
  const root = await makeRoot();
  onTestFinished(async () => await removeRoot(root));
  const path = join(root, "sessions.sqlite");
  await reopen(path);
  return path;
}

// 打开一次就触发「结构对齐 + 数据迁移」那条路（迁移记账也在里面）。
async function reopen(path: string): Promise<void> {
  const backend = await openRdbBackend({
    type: "sqlite",
    path,
    journalMode: "wal",
    busyTimeout: 5000,
  });
  await backend.close();
}

function indexNames(path: string): string[] {
  const reader = new DatabaseSync(path);
  try {
    return rowsOf(reader.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all())
      .map((row) => textOf(row, "name"))
      .sort();
  } finally {
    reader.close();
  }
}

// 历史库的样子：迁移加过的第二份索引（`*_v2_*`）+ 与表级 UNIQUE 重复的显式唯一索引。
function seedLegacyIndexes(path: string): void {
  const writer = new DatabaseSync(path);
  try {
    writer.exec(
      'CREATE INDEX "idx_session_events_v2_event_id" ON "t_session_events" ("f_event_id")',
    );
    writer.exec('CREATE INDEX "idx_events_v2_kind" ON "t_events" ("f_kind")');
    writer.exec(
      'CREATE UNIQUE INDEX "uq_session_segments_segment" ON "t_session_segments" ("f_session_id", "f_segment_id")',
    );
    // 人工加的性能索引：目录里没有、也没有等价项——删它要人决定，这里必须留着。
    writer.exec('CREATE INDEX "idx_events_experiment" ON "t_events" ("f_encoding")');
  } finally {
    writer.close();
  }
}

describe("冗余索引清理", () => {
  test("历史残留的第二份索引被收掉；定义里的索引与人工索引都留着", async () => {
    const path = await freshDatabase();
    seedLegacyIndexes(path);
    const before = indexNames(path);
    expect(before, "前置：残留索引确实建进去了").toEqual(
      expect.arrayContaining([
        "idx_session_events_v2_event_id",
        "idx_events_v2_kind",
        "uq_session_segments_segment",
      ]),
    );

    await reopen(path);
    const after = indexNames(path);

    // ① 第二份索引消失：`f_event_id`、`f_kind` 的普通索引各留一份，唯一索引由表级 UNIQUE 的隐式索引负责。
    expect(after).not.toContain("idx_session_events_v2_event_id");
    expect(after).not.toContain("idx_events_v2_kind");
    expect(after).not.toContain("uq_session_segments_segment");

    // ② 定义里的那一份还在（读路径依赖它）。
    expect(after).toContain("idx_session_events_event_id");
    expect(after).toContain("idx_events_kind");
    expect(after).toContain("sqlite_autoindex_t_session_segments_1");

    // ③ 人工索引不动。
    expect(after).toContain("idx_events_experiment");
  });

  test("记账之后不再执行：第二次打开索引集合不变", async () => {
    const path = await freshDatabase();
    seedLegacyIndexes(path);
    await reopen(path);
    const once = indexNames(path);
    await reopen(path);
    expect(indexNames(path)).toEqual(once);
  });

  test("表达式索引按表达式比等价身份：不同表达式与普通列索引都不误判，同一表达式的重复项被收掉", async () => {
    const path = await freshDatabase();
    const writer = new DatabaseSync(path);
    try {
      // 与 catalog 的 idx_sessions_title（表达式 lower(f_title)）不同表达式的人工索引：不是等价项，不能动。
      writer.exec('CREATE INDEX "idx_sessions_title_other" ON "t_sessions" (lower(f_cwd))');
      // 原列的普通索引：列不等于表达式，也不是 idx_sessions_title 的等价项。
      writer.exec('CREATE INDEX "idx_sessions_title_col" ON "t_sessions" ("f_title")');
      // 同一表达式（只是引号写法不同、规范化后相同）的第二份：这才是冗余项。
      writer.exec('CREATE INDEX "idx_sessions_title_dup" ON "t_sessions" (lower("f_title"))');
    } finally {
      writer.close();
    }

    await reopen(path);
    const after = indexNames(path);

    expect(after).toContain("idx_sessions_title");
    // 不同表达式与普通列索引都不是重复项，留着。
    expect(after).toContain("idx_sessions_title_other");
    expect(after).toContain("idx_sessions_title_col");
    // 同一表达式的第二份被收掉。
    expect(after).not.toContain("idx_sessions_title_dup");
  });
});
