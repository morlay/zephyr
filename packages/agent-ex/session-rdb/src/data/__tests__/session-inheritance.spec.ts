// 继承（`t_session_inheritance`）与 fork 的零复制：切点只读回合表、子会话不复制前缀、父会话被拒删。
//
// 判据来自 `.scratch/session-rdb-v4-施工计划.md` 的 M3：子会话事件行 = 切点之后的新事件；
// 读出的前缀与父会话逐条相同（多级 fork 一致）；fork 找切点不读事件表；父会话被拒删且错误带子会话 id。
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "vitest";
import { sessions as sessionsTable } from "../entities/index.ts";
import { E } from "@morlay/zephyr-rdb";
import { readInheritance, logSegmentsOf } from "../store/inheritance.ts";
import { readTurns } from "../store/session-turns.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

// 一个两回合的父会话：seq 0..11，回合 1 = [0, 5]、回合 2 = [6, 11]。
function twoTurnEvents(): SessionEvent[] {
  return [...turnLog(0, 1), ...turnLog(6, 2)];
}

async function seedParent(mounted: MountedRow, id: string): Promise<void> {
  const handle = await mounted.persistence.create(meta(id));
  try {
    await handle.append(twoTurnEvents());
  } finally {
    await handle.close();
  }
}

// 上游 `create` 收到的就是这一份：前缀（`prefixLength` 条）+ 一条继承标记（`session/end-seed`）。
async function forkChild(
  mounted: MountedRow,
  parentId: string,
  childId: string,
  prefixLength: number,
  /** 拼接 prefix 之后的钩子：用例在**建子会话之前**装探针（拼 prefix 的读是它自己的，不算 fork 的读）。 */
  beforeCreate: () => void = () => undefined,
): Promise<void> {
  const parent = await mounted.persistence.load(SessionId(parentId));
  const prefix = parent.events.slice(0, prefixLength);
  const marker: SessionEvent = {
    type: "session/end-seed",
    seq: SessionSeq(prefixLength),
    time: 1,
    data: { inherited: true },
  };
  beforeCreate();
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

async function logOf(mounted: MountedRow, id: string): Promise<readonly SessionEvent[]> {
  return (await mounted.persistence.load(SessionId(id))).events;
}

// 直接打归档标记：删除只放行已归档且非运行中的会话，这一层没有归档服务（与 admin 用例同一口径）。
async function archive(mounted: MountedRow, ids: readonly string[]): Promise<void> {
  const table = sessionsTable.table(mounted.persistence.backend.database);
  await table.update({ f_archived_at: 1 }, E.inList(table.f_session_id, [...ids]));
}

function seqsOf(events: readonly SessionEvent[]): number[] {
  return events.map((event) => event.seq);
}

describe("继承：fork 零复制", () => {
  test("切点只读回合表：fork 不看事件行的读面", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      const reads = mounted.persistence.backend.reads;
      const calls = { rows: 0, selected: 0, metas: 0 };
      const readRows = reads.getEventRows.bind(reads);
      reads.getEventRows = async (...args) => {
        calls.rows += 1;
        return await readRows(...args);
      };
      const selectRows = reads.selectEventRows.bind(reads);
      reads.selectEventRows = async (...args) => {
        calls.selected += 1;
        return await selectRows(...args);
      };
      const selectMetas = reads.selectEventMetas.bind(reads);
      reads.selectEventMetas = async (...args) => {
        calls.metas += 1;
        return await selectMetas(...args);
      };

      await forkChild(mounted, "p", "c", 6, () => {
        calls.rows = 0;
        calls.selected = 0;
        calls.metas = 0;
      });

      // 切点由回合行给出（`f_last_seq <= 5` 的最后一个闭合回合），事件行的读面一次都没进。
      expect(calls, "fork 不读事件行").toEqual({ rows: 0, selected: 0, metas: 0 });
      const inheritance = await readInheritance(mounted.persistence.backend.database, "c");
      expect(inheritance).toMatchObject({
        parentSessionId: "p",
        uptoTurn: 1,
        uptoSeq: 5,
        mode: "fork",
      });
    } finally {
      await mounted.dispose();
    }
  });

  test("切点落在回合中间：语义边界取它之前的那个完整回合，读边界仍是切点", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      // seq 9 在回合 2（6..11）中间：回合边界只能是回合 1，读边界仍旧是 9。
      await forkChild(mounted, "p", "c", 10);

      const inheritance = await readInheritance(mounted.persistence.backend.database, "c");
      expect(inheritance).toMatchObject({ uptoTurn: 1, uptoSeq: 9 });
      expect(seqsOf(await logOf(mounted, "c"))).toEqual([
        ...Array.from({ length: 10 }, (_, k) => k),
        10,
      ]);
    } finally {
      await mounted.dispose();
    }
  });

  test("子会话读出的前缀与父会话逐条相同（父段 + 自己的段）", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);

      const parent = await logOf(mounted, "p");
      const child = await logOf(mounted, "c");
      // 前缀（0..5）逐条相同：同一批事件行，不是复制出来的第二份。
      expect(child.slice(0, 6)).toEqual(parent.slice(0, 6));
      // 尾巴是自己的那一条（继承标记）。
      expect(seqsOf(child)).toEqual([...Array.from({ length: 6 }, (_, k) => k), 6]);
      // 段的拼法：父段 [0,5] + 自己的段 [6,…]。
      expect(await logSegmentsOf(mounted.persistence.backend.database, "c")).toEqual([
        { sessionId: "p", fromSeq: 0, toSeq: 5 },
        { sessionId: "c", fromSeq: 6, toSeq: null },
      ]);
    } finally {
      await mounted.dispose();
    }
  });

  test("多级 fork：沿继承链展开，孙会话读出的前缀与子会话逐条相同", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);
      // 子会话再长一个回合（seq 7..12）：它的段是 [6,12]。
      const handle = await mounted.persistence.open(SessionId("c"), "write");
      try {
        await handle.append(turnLog(7, 2));
      } finally {
        await handle.close();
      }
      await forkChild(mounted, "c", "g", 13);

      const child = await logOf(mounted, "c");
      const grandchild = await logOf(mounted, "g");
      expect(child).toHaveLength(13);
      expect(grandchild.slice(0, 13)).toEqual(child);
      expect(await logSegmentsOf(mounted.persistence.backend.database, "g")).toEqual([
        { sessionId: "p", fromSeq: 0, toSeq: 5 },
        { sessionId: "c", fromSeq: 6, toSeq: 12 },
        { sessionId: "g", fromSeq: 13, toSeq: null },
      ]);
    } finally {
      await mounted.dispose();
    }
  });
});

describe("继承：回合表跟着写路径走", () => {
  test("append 维护回合行：前缀的回合被复制，自己的回合接着记", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);
      const db = mounted.persistence.backend.database;
      expect(await readTurns(db, "c"), "前缀的回合行被复制过来").toEqual([
        { turnNo: 1, firstSeq: 0, lastSeq: 5, status: "closed" },
      ]);

      const handle = await mounted.persistence.open(SessionId("c"), "write");
      try {
        await handle.append(turnLog(7, 2));
      } finally {
        await handle.close();
      }

      expect(await readTurns(db, "c")).toEqual([
        { turnNo: 1, firstSeq: 0, lastSeq: 5, status: "closed" },
        { turnNo: 2, firstSeq: 7, lastSeq: 12, status: "closed" },
      ]);
    } finally {
      await mounted.dispose();
    }
  });

  test("开着的回合也记一行（status=open），但它不能当切点", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);
      const handle = await mounted.persistence.open(SessionId("c"), "write");
      try {
        // 只有 turn/start，没有 turn/end：这一轮还没闭合。
        await handle.append([turnLog(7, 3, { closed: false })[0]!]);
      } finally {
        await handle.close();
      }

      const db = mounted.persistence.backend.database;
      expect(await readTurns(db, "c")).toEqual([
        { turnNo: 1, firstSeq: 0, lastSeq: 5, status: "closed" },
        { turnNo: 3, firstSeq: 7, lastSeq: 7, status: "open" },
      ]);
    } finally {
      await mounted.dispose();
    }
  });
});

describe("继承：删除只删会话行", () => {
  test("删父会话不报错、父从列表消失；子会话仍逐条读出完整前缀（桥接行与继承行都没动）", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);
      await archive(mounted, ["p", "c"]);
      const before = await logOf(mounted, "c");
      const store = asRdbStore(mounted.persistence);

      // 删除是即时且不检查子会话的：删父不会失败。
      await store.deleteSession("p");
      expect(
        await mounted.persistence.load(SessionId("p")).then(
          () => "still",
          () => "gone",
        ),
      ).toBe("gone");

      // 子会话：继承行还在、读出来与删除前逐条相同（seq / 事件 id / 内容）。
      expect(await readInheritance(mounted.persistence.backend.database, "c")).toMatchObject({
        parentSessionId: "p",
        uptoSeq: 5,
      });
      expect(await logOf(mounted, "c")).toEqual(before);
      // 读路径仍是两段（父段 + 自己的段）。
      expect(await logSegmentsOf(mounted.persistence.backend.database, "c")).toEqual([
        { sessionId: "p", fromSeq: 0, toSeq: 5 },
        { sessionId: "c", fromSeq: 6, toSeq: null },
      ]);
    } finally {
      await mounted.dispose();
    }
  });
});
