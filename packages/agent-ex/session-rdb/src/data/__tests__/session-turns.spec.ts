// 回合表（`t_session_turns`）：建表、回填（离线迁移）、幂等。
//
// 判据来自 `.scratch/session-rdb-v4-施工计划.md` 的 M2：**每会话回合行数 = 该会话 `turn/end` 事件数**。
// 回填不在打开库的路径上（`.agents/designs/20261209-结构迁移与版本.md` 判据 1），所以用例直接调回填函数，
// 另有一条用例钉住「打开库不搬家」。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { count, E } from "@morlay/zephyr-rdb";
import { SessionId } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, oneTurnLog, twoTurnLog } from "@morlay/dsh-session/testing";
import { describe, expect, test } from "vitest";
import { sessionTurns } from "../entities/index.ts";
import type { Backend } from "../backend.ts";
import { backfillSessionTurns, readTurns } from "../store/session-turns.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

function backendOf(mounted: MountedRow): Backend {
  return mounted.persistence.backend;
}

async function writeLog(
  mounted: MountedRow,
  id: string,
  events: readonly SessionEvent[],
): Promise<void> {
  const handle = await mounted.persistence.create(meta(SessionId(id)));
  try {
    if (events.length > 0) await handle.append(events);
  } finally {
    await handle.close();
  }
}

// 一个会话在库里有多少行回合（直接数表，不经过被测的读函数）。
async function turnCountOf(backend: Backend, id: string): Promise<number> {
  const table = sessionTurns.table(backend.database);
  for await (const row of table
    .select({ n: count() })
    .where(E.eq(table.f_session_id, id))) {
    return Number(row.n);
  }
  return 0;
}

function endsOf(events: readonly SessionEvent[]): number {
  return events.filter((event) => (event.type as string) === "turn/end").length;
}

// 旧库的样子：有日志、没有回合行（v3 库就是这个状态）。
async function withoutTurns(mounted: MountedRow): Promise<void> {
  await sessionTurns.table(backendOf(mounted).database).delete();
}

describe("回合表：回填", () => {
  test("每会话回合行数 = 该会话 turn/end 事件数", async () => {
    const mounted = await mount();
    try {
      await writeLog(mounted, "one-turn", oneTurnLog());
      await writeLog(mounted, "two-turns", twoTurnLog());
      await withoutTurns(mounted);

      const { filled, total } = await backfillSessionTurns(backendOf(mounted).database);

      expect({ filled, total }, "两个会话都回填了").toEqual({ filled: 2, total: 2 });
      expect(await turnCountOf(backendOf(mounted), "one-turn")).toBe(endsOf(oneTurnLog()));
      expect(await turnCountOf(backendOf(mounted), "two-turns")).toBe(endsOf(twoTurnLog()));
    } finally {
      await mounted.dispose();
    }
  });

  test("回合的区间与状态按 turn/start / turn/end 的坐标给", async () => {
    const mounted = await mount();
    try {
      await writeLog(mounted, "two-turns", twoTurnLog());
      await withoutTurns(mounted);
      await backfillSessionTurns(backendOf(mounted).database);

      const rows = await readTurns(backendOf(mounted).database, "two-turns");
      expect(rows).toEqual([
        { turnNo: 1, firstSeq: 0, lastSeq: 5, status: "closed" },
        { turnNo: 2, firstSeq: 6, lastSeq: 11, status: "closed" },
      ]);
    } finally {
      await mounted.dispose();
    }
  });

  test("重跑不产生重复行（中断后再次整理）", async () => {
    const mounted = await mount();
    try {
      await writeLog(mounted, "two-turns", twoTurnLog());
      await withoutTurns(mounted);
      await backfillSessionTurns(backendOf(mounted).database);
      const once = await readTurns(backendOf(mounted).database, "two-turns");

      const again = await backfillSessionTurns(backendOf(mounted).database);

      expect(again, "已经有回合行的会话不再回填").toEqual({ filled: 0, total: 0 });
      expect(await readTurns(backendOf(mounted).database, "two-turns")).toEqual(once);
    } finally {
      await mounted.dispose();
    }
  });

  test("没有回合事件的会话不建行", async () => {
    const mounted = await mount();
    try {
      await writeLog(mounted, "empty", []);
      await writeLog(mounted, "one-turn", oneTurnLog());
      await withoutTurns(mounted);

      await backfillSessionTurns(backendOf(mounted).database);

      expect(await turnCountOf(backendOf(mounted), "empty")).toBe(0);
      expect(await turnCountOf(backendOf(mounted), "one-turn")).toBe(1);
    } finally {
      await mounted.dispose();
    }
  });
});

describe("回合表：数据迁移不在打开路径上", () => {
  test("重开一个 v3 形状的库：回合表还是空的，只有一条待办提示", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rdb-turns-backfill-"));
    const path = join(dir, "sessions.sqlite");
    try {
      const first = await mount({ config: { type: "sqlite", path } });
      try {
        await writeLog(first, "one-turn", oneTurnLog());
        await withoutTurns(first);
      } finally {
        await first.dispose();
      }

      const second = await mount({ config: { type: "sqlite", path } });
      try {
        expect(await turnCountOf(backendOf(second), "one-turn"), "打开库不搬家").toBe(0);
      } finally {
        await second.dispose();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});