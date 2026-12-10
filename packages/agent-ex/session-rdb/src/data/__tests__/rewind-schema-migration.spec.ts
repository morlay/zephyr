// `applyRewindSchema`：rewind（就地截断）软删形态里的**数据回填**那一步的老库判据。
//
// 为什么必须用「老形状的库」起步：`mount()` 建的是新库，表按定义建好、迁移那条根本不会执行——
// 那样测出来的绿是假的。这里先把两张表改回老形状（无 `f_deleted_at`、两列唯一约束；继承表无
// `f_upto_event_id`），再走**生产同一条路**：结构对齐（`ensureSchema`，`runMigrations` 的第一件事）
// 把形状带回来，迁移只做回填。
//
// 这里**不再**断言「唯一约束从两列变成三元」：那是框架层的能力（`zephyr-rdb` 的 `rebuild-table`），
// 判据在 `packages/zephyr/zephyr-rdb/src/__tests__/schema-rebuild.spec.ts`，业务包再测一遍只是重复。
import { DatabaseSync } from "node:sqlite";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { ensureSchema } from "@morlay/zephyr-rdb";
import { catalog } from "../entities/index.ts";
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
 * 把两张表改回**老形状**（升级之前的样子）：`t_session_events` 无 `f_deleted_at`、唯一约束两列；
 * `t_session_inheritance` 无 `f_upto_event_id`。
 * 列清单手写是有意的：老形状本来就是这一份，用当前定义反推就测不出「老库升级这条路走不走得通」。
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
  test("结构由 ensureSchema 对齐；回填一次是 true、再一次是 false", async () => {
    const path = await freshPath();
    const mounted = await mount({ config: { type: "sqlite", path } });
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);
    } finally {
      await mounted.dispose();
    }
    degradeToLegacyShape(path);

    const reopened = await mount({ config: { type: "sqlite", path } });
    try {
      const db = reopened.persistence.backend.database;
      // 结构（两列 + 三元唯一约束）由表定义算：生产里这是 `runMigrations` 的第一件事。
      // 这里显式跑一遍，好让回填只面对「结构已对齐的数据」——迁移本体不再补列、也不再重建表。
      await ensureSchema(db, catalog);
      expect(await applyRewindSchema(db), "第一次真的回填了").toBe(true);
      expect(await applyRewindSchema(db), "都盖过章就短路（不再扫表）").toBe(false);
    } finally {
      await reopened.dispose();
    }

    expect(inheritanceRow(path, "c")["f_upto_event_id"], "切点事件 id 盖上了").not.toBe("");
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
        const db = reopened.persistence.backend.database;
        await ensureSchema(db, catalog);
        await applyRewindSchema(db, { warn: (message) => warnings.push(message) });
      } finally {
        await reopened.dispose();
      }

      expect(inheritanceRow(path, "happy-child")["f_upto_event_id"], "完整的那条盖章了").toBe(
        goodParentAnchor,
      );
      expect(inheritanceRow(path, "sad-child")["f_upto_event_id"], "有缺口的那条留空串").toBe("");
      expect(
        warnings.some((line) => line.includes("跳过")),
        "跳过条数进日志",
      ).toBe(true);
    } finally {
      await mounted.dispose().catch(() => {});
    }
  });
});
