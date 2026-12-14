// `backfillUsageTables` 的三条判据：**分批真的分了**、**结果与一次跑完相同**、**整理期间不让出就挂**。
//
// 真机事故：这一条 `INSERT … SELECT` 扫 122 万事件，同步驱动独占事件循环整个时长 → 页面轮询
// `organizeStatus` 拿不到响应，用户看到「接口断了」。
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";
import { eventUsage } from "../entities/index.ts";
import { backfillUsageTables } from "../store/stats-backfill.ts";

// 给一个回合里的助手消息补上 usage（`t_event_usage` 的唯一来源就是它）。
function withUsage(events: readonly SessionEvent[], totalTokens: number): SessionEvent[] {
  return events.map((event) =>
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

// 造 `count` 个回合（每回合一条带用量的助手消息），返回它们的 token 总数。
async function seed(mounted: MountedRow, id: string, count: number): Promise<number[]> {
  const totals: number[] = [];
  const events: SessionEvent[] = [];
  let seq = 0;
  for (let index = 0; index < count; index += 1) {
    const totalTokens = 100 + index;
    totals.push(totalTokens);
    const turn = withUsage(turnLog(seq, index + 1), totalTokens);
    events.push(...turn);
    seq += turn.length;
  }
  const handle = await mounted.persistence.create(meta(id, "/work"));
  try {
    await handle.append(events);
  } finally {
    await handle.close();
  }
  return totals;
}

async function freshPath(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "rdb-usage-backfill-"));
  return join(dir, "sessions.sqlite");
}

describe("usage 回填分批", () => {
  test("分批真的分了：批大小 2、6 条带用量的事件 → onBatch 至少 3 次，且每批不超过 2 行", async () => {
    const mounted = await mount();
    try {
      await seed(mounted, "batched", 6);
      const db = mounted.persistence.backend.database;
      await eventUsage.table(db).delete();

      const batches: number[] = [];
      await backfillUsageTables(db, {
        batchSize: 2,
        onBatch: async (batch) => {
          batches.push(batch.rows);
        },
      });

      expect(batches.length, "至少三批").toBeGreaterThanOrEqual(3);
      expect(
        batches.every((rows) => rows <= 2),
        "每批不超过批大小",
      ).toBe(true);
    } finally {
      await mounted.dispose();
    }
  });

  test("结果不变：分批回填与一次跑完的 t_event_usage 逐值相同", async () => {
    const path = await freshPath();
    const first = await mount({ config: { type: "sqlite", path } });
    let expected: Record<string, unknown>[] = [];
    let batched: Record<string, unknown>[] = [];
    try {
      await seed(first, "same", 5);
      const db = first.persistence.backend.database;
      const readAll = async (): Promise<Record<string, unknown>[]> => {
        const rows: Record<string, unknown>[] = [];
        for await (const row of eventUsage.table(db).select()) rows.push({ ...row });
        return rows.sort((left, right) =>
          String(left["f_event_id"]).localeCompare(String(right["f_event_id"])),
        );
      };
      // 一次跑完（默认批大小远大于这 5 行）。
      await eventUsage.table(db).delete();
      await backfillUsageTables(db, { sessions: false });
      expected = await readAll();
      // 分批跑（批大小 1）。
      await eventUsage.table(db).delete();
      await backfillUsageTables(db, { batchSize: 1, sessions: false });
      batched = await readAll();
    } finally {
      await first.dispose();
    }
    expect(batched).toEqual(expected);
  });
});
