// `applyRewindSchema`（rewind 软删的**唯一**迁移）的老库判据。
//
// 为什么必须用「老形状的库」起步：`mount()` 建的是新库，表按定义建好、迁移那条根本不会执行——
// 那样测出来的绿是假的。这里先把两张表改回老形状（无 `f_deleted_at`、两列唯一约束；继承表无 `f_upto_event_id`），
// 再调迁移本体。
import { DatabaseSync } from "node:sqlite";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { applyRewindSchema } from "../store/rewind-schema.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";
import { recordView } from "../record.ts";

async function freshPath(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "rdb-rewind-schema-"));
  return join(dir, "sessions.sqlite");
}

function rowOf(value: unknown): Record<string, unknown> {
  const record = recordView(value);
  if (record === undefined) throw new Error("期望一行结果");
  return record;
}

async function seedParent(mounted: MountedRow, id: string): Promise<void> {
  const handle = await mounted.persistence.create(meta(id));
  try {
    await handle.append([...turnLog(0, 1), ...turnLog(6, 2)]);
  } finally {
    await handle.close();
  }
}

async function forkChild(
  mounted: MountedRow,
  parentId: string,
  childId: string,
  prefixLength: number,
): Promise<void> {
  const parent = await mounted.persistence.load(SessionId(parentId));
  const prefix = parent.events.slice(0, prefixLength);
  const marker: SessionEvent = {
    type: "session/end-seed",
    seq: SessionSeq(prefixLength),
    time: 1,
    data: { inherited: true },
  };
  const handle = await mounted.persistence.create(
    { ...meta(childId), isSeeded: true },
    {
      inheritedEventCount: SessionLogOffset(prefixLength),
      parentSource: {
        sessionId: SessionId(parentId),
        endSeq: SessionLogOffset(prefixLength),
        events: [...prefix, marker],
      },
    },
  );
  await handle.close();
}

/**
 * 把两张表改回**老形状**（迁移之前的样子）：
 * - `t_session_events`：无 `f_deleted_at`、唯一约束两列；
 * - `t_session_inheritance`：无 `f_upto_event_id`。
 * 列清单手写是有意的：老形状本来就是这一份，用当前定义反推反而测不出「迁移能不能识别旧约束」。
 * @param path - 库路径。
 */
function degradeToLegacyShape(path: string): void {
  const sqlite = new DatabaseSync(path);
  try {
    sqlite.exec(`
      CREATE TABLE t_session_events_old (
        f_id INTEGER PRIMARY KEY AUTOINCREMENT,
        f_session_id TEXT NOT NULL,
        f_event_id TEXT NOT NULL,
        f_sequence INTEGER NOT NULL,
        f_surface_op TEXT,
        f_segment_id INTEGER,
        UNIQUE (f_session_id, f_sequence)
      );
      INSERT INTO t_session_events_old (f_id, f_session_id, f_event_id, f_sequence, f_surface_op, f_segment_id)
        SELECT f_id, f_session_id, f_event_id, f_sequence, f_surface_op, f_segment_id FROM t_session_events;
      DROP TABLE t_session_events;
      ALTER TABLE t_session_events_old RENAME TO t_session_events;

      CREATE TABLE t_session_inheritance_old (
        f_session_id TEXT PRIMARY KEY NOT NULL,
        f_parent_session_id TEXT NOT NULL,
        f_upto_turn INTEGER NOT NULL,
        f_upto_seq INTEGER NOT NULL,
        f_mode TEXT NOT NULL,
        f_created_at BIGINT NOT NULL
      );
      INSERT INTO t_session_inheritance_old
        SELECT f_session_id, f_parent_session_id, f_upto_turn, f_upto_seq, f_mode, f_created_at FROM t_session_inheritance;
      DROP TABLE t_session_inheritance;
      ALTER TABLE t_session_inheritance_old RENAME TO t_session_inheritance;
    `);
  } finally {
    sqlite.close();
  }
}

function bridgeIds(path: string): { id: number; eventId: string }[] {
  const sqlite = new DatabaseSync(path, { readOnly: true });
  try {
    return sqlite
      .prepare("SELECT f_id, f_event_id FROM t_session_events ORDER BY f_id")
      .all()
      .map((value) => {
        const row = rowOf(value);
        return { id: Number(row["f_id"]), eventId: String(row["f_event_id"]) };
      });
  } finally {
    sqlite.close();
  }
}

// 表级唯一约束的列（`origin = "u"` 那条）：SQLite 的 UNIQUE 建在 `sqlite_autoindex_*` 上，只能这样读。
function uniqueConstraintColumns(path: string, table: string): string[] {
  const sqlite = new DatabaseSync(path, { readOnly: true });
  try {
    for (const value of sqlite.prepare(`PRAGMA index_list("${table}")`).all()) {
      const index = rowOf(value);
      if (index["origin"] !== "u") continue;
      const name = String(index["name"]);
      return sqlite
        .prepare(`PRAGMA index_info("${name}")`)
        .all()
        .map((info) => String(rowOf(info)["name"]));
    }
    return [];
  } finally {
    sqlite.close();
  }
}

function inheritanceRow(path: string, child: string): Record<string, unknown> {
  const sqlite = new DatabaseSync(path, { readOnly: true });
  try {
    return rowOf(
      sqlite.prepare("SELECT * FROM t_session_inheritance WHERE f_session_id = ?").get(child),
    );
  } finally {
    sqlite.close();
  }
}

describe("rewind 软删的迁移（老库）", () => {
  test("迁一次是 true、再一次是 false；行数与 f_id 逐一相等；唯一约束变成三元", async () => {
    const path = await freshPath();
    const mounted = await mount({ config: { type: "sqlite", path } });
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);
      await mounted.dispose();
      degradeToLegacyShape(path);
      const before = bridgeIds(path);

      const reopened = await mount({ config: { type: "sqlite", path } });
      try {
        const db = reopened.persistence.backend.database;
        expect(await applyRewindSchema(db), "第一次真的改了").toBe(true);
        expect(await applyRewindSchema(db), "形状已对就短路（不记账、不重建）").toBe(false);
      } finally {
        await reopened.dispose();
      }

      expect(bridgeIds(path), "行数与 f_id 逐一相等（f_id 跳号会断增量读）").toEqual(before);
      expect(uniqueConstraintColumns(path, "t_session_events"), "唯一约束是三元").toEqual([
        "f_session_id",
        "f_sequence",
        "f_deleted_at",
      ]);
    } finally {
      await mounted.dispose().catch(() => {});
    }
  });
});

describe("继承行的切点事件 id 回填", () => {
  test("父前缀完整时盖章；父有缺口时留空串并计数", async () => {
    const path = await freshPath();
    const mounted = await mount({ config: { type: "sqlite", path } });
    try {
      await seedParent(mounted, "good-parent");
      await forkChild(mounted, "good-parent", "happy-child", 6);
      await seedParent(mounted, "gap-parent");
      await forkChild(mounted, "gap-parent", "sad-child", 6);
      const goodParentAnchor = await (async () => {
        const sqlite = new DatabaseSync(path, { readOnly: true });
        try {
          return String(
            rowOf(
              sqlite
                .prepare(
                  "SELECT f_event_id FROM t_session_events WHERE f_session_id = 'good-parent' AND f_sequence = 5",
                )
                .get(),
            )["f_event_id"],
          );
        } finally {
          sqlite.close();
        }
      })();
      await mounted.dispose();
      // 缺口：把 gap-parent 从 seq 5 起的桥接行删掉（前缀少一段），再改回老形状。
      const sqlite = new DatabaseSync(path);
      try {
        sqlite.exec(
          "DELETE FROM t_session_events WHERE f_session_id = 'gap-parent' AND f_sequence >= 5",
        );
      } finally {
        sqlite.close();
      }
      degradeToLegacyShape(path);

      const warnings: string[] = [];
      const reopened = await mount({ config: { type: "sqlite", path } });
      try {
        await applyRewindSchema(reopened.persistence.backend.database, {
          warn: (message) => warnings.push(message),
        });
      } finally {
        await reopened.dispose();
      }

      expect(inheritanceRow(path, "happy-child")["f_upto_event_id"], "完整的那条盖章了").toBe(
        goodParentAnchor,
      );
      expect(inheritanceRow(path, "sad-child")["f_upto_event_id"], "有缺口的那条留空串").toBe("");
      expect(warnings.some((line) => line.includes("跳过")), "跳过条数进了日志").toBe(true);
    } finally {
      await mounted.dispose().catch(() => {});
    }
  });
});