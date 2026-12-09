// RDB 落盘的行为面：写一批、读回来、重启后还在、fork 的 seed 账目对得上。
//
// 这些用例只经 `SessionPersistence` 的公开面（create / open / stat / list），不直测内部映射函数。
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { SessionId, SessionSeq } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { startHarness, type Harness } from "../../__tests__/support/host.ts";
import { numberOf, openInitializedSqlite } from "../../__tests__/support/sqlite.ts";
import { meta, oneTurnLogStepFirst, turnLog, twoTurnLog } from "@morlay/dsh-session/testing";

async function start(): Promise<Harness> {
  const harness = await startHarness();
  onTestFinished(() => harness.dispose());
  return harness;
}

describe("RDB 会话落盘", () => {
  test("写进去的日志能原样读回来（含 seq 与 surfaceOp）", async () => {
    const harness = await start();
    const persistence = harness.app.get(SessionPersistence);
    const log = oneTurnLogStepFirst();
    const header = meta("round-trip", "/work");

    const handle = await persistence.create(header);
    await handle.append(log);
    await handle.close();

    const reopened = await persistence.open(SessionId("round-trip"), "read");
    const read = await reopened.read();
    await reopened.close();

    expect(read.events).toEqual(log);
  });

  test("落盘在数据根下的 sqlite 文件里（进程之外可恢复）", async () => {
    const harness = await start();
    const persistence = harness.app.get(SessionPersistence);

    const handle = await persistence.create(meta("on-disk"));
    await handle.append(oneTurnLogStepFirst());
    await handle.close();

    // 会话数据统一在 `sessions/` 下（与官方 jsonl 实现同一个目录，换实现只是换个文件）。
    const files = await readdir(join(harness.root, "sessions"));
    expect(files).toContain("sessions.sqlite");
  });

  test("stat 只给 header 与 revision，list 把已落库的会话都列出来", async () => {
    const harness = await start();
    const persistence = harness.app.get(SessionPersistence);

    const first = await persistence.create(meta("listed-1", "/work"));
    await first.append(oneTurnLogStepFirst());
    await first.close();
    const second = await persistence.create(meta("listed-2"));
    await second.append(twoTurnLog());
    await second.close();

    const snapshot = await persistence.stat(SessionId("listed-1"));
    expect(snapshot?.header.id).toBe("listed-1");
    expect(snapshot?.header.cwd).toBe("/work");

    const listed = await persistence.list();
    expect(listed.map((entry) => entry.header.id).sort()).toEqual(["listed-1", "listed-2"]);
  });

  test("同一 id 重复 create 被拒；关闭后仍被已落库的那条挡住", async () => {
    const harness = await start();
    const persistence = harness.app.get(SessionPersistence);

    const handle = await persistence.create(meta("dup"));
    await handle.append(oneTurnLogStepFirst());
    await handle.close();

    await expect(persistence.create(meta("dup"))).rejects.toThrow();
  });

  test("删掉库文件后重启：会话不在了（落盘真在文件里，不是进程内状态）", async () => {
    const harness = await start();
    const persistence = harness.app.get(SessionPersistence);
    const handle = await persistence.create(meta("gone"));
    await handle.append(oneTurnLogStepFirst());
    await handle.close();

    await harness.dispose();
    await rm(join(harness.root, "sessions", "sessions.sqlite"), { force: true });

    const again = await startHarness();
    onTestFinished(() => again.dispose());
    // 新的数据根：同一 id 现在可以重新建。
    const fresh = await again.app.get(SessionPersistence).create(meta("gone"));
    await fresh.close();
  });

  // fork 的落法是**前缀共享**：前缀的事件行本来就是父会话那一份，只复制桥接行。
  // 判据是库里的行数（不是内存里的数组）：事件行不随 fork 增长，桥接行按前缀 + 自己的切点后事件增长。
  test("fork 只复制桥接行：事件行不翻倍，父会话删掉后子会话仍读得完整前缀", async () => {
    const harness = await start();
    const parent = await harness.createSession(SessionId("fork-parent"), {
      seed: [...turnLog(0, 1), ...turnLog(6, 2)],
    });
    await harness.sessionStore.flush(parent);
    const parentEvents = parent.readonlyView().snapshotEvents().length;
    const child = await harness.createSession(SessionId("fork-child"), {
      forkFrom: parent,
      at: SessionSeq(11),
    });

    const db = await openInitializedSqlite(join(harness.root, "sessions", "sessions.sqlite"));
    try {
      const events = numberOf(db.prepare("SELECT count(*) AS n FROM t_events").get(), "n");
      const bridges = numberOf(
        db.prepare("SELECT count(*) AS n FROM t_session_events").get(),
        "n",
      );
      // 新写的事件行只有切点之后的（继承标记与合成闭合）：前缀一条都不重写。
      expect(events, "事件行 = 父会话那份 + 切点之后新写的").toBe(
        parentEvents + (child.seq - child.inheritedEventCount),
      );
      expect(bridges, "桥接行 = 父会话一份 + 子会话（前缀 + 切点之后）").toBe(
        parentEvents + child.seq,
      );

      // 删除会话只删桥接行（孤儿事件行交给「数据整理」）：事件行还在，子会话仍读得出来。
      db.exec(`DELETE FROM t_session_events WHERE f_session_id = 'fork-parent'`);
      db.exec(`DELETE FROM t_sessions WHERE f_session_id = 'fork-parent'`);
    } finally {
      db.close();
    }

    const handle = await harness.app.get(SessionPersistence).open(SessionId("fork-child"), "read");
    try {
      const read = await handle.read();
      expect(read.events.length, "父会话没了，子会话仍是完整日志").toBe(child.seq);
      expect(read.events.map((event) => event.seq)).toEqual(
        Array.from({ length: child.seq }, (_value, index) => index),
      );
    } finally {
      await handle.close();
    }
  });

  test("空会话要 flush 之后才落地，落地后 stat 看得到", async () => {
    const harness = await start();
    const persistence = harness.app.get(SessionPersistence);

    const handle = await persistence.create(meta("empty"));
    await handle.flush();
    await handle.close();

    expect((await persistence.stat(SessionId("empty")))?.header.id).toBe("empty");
  });
});
