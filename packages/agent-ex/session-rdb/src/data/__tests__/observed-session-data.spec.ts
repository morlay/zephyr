// 观测数据面的 `fork`：上游 `session/fork` 就是从 `(await sessionQuery.observeSession(id)).data` 上取 fork 的
// （vendor/…/api/session-controller/src/commands.ts:300），所以观测交出去的那份数据面必须能 fork。
//
// 用例钉两件事：① 种子来自**观测已有的内存日志**（切点前缀 + 继承标记），子数据面走数据面写路径；
// ② 数据面缺席时**原样**抛上游的错误（不吞成 undefined、不换形状）：0.3.0 起数组数据面的 `fork` 恒拒，
import { SessionData, SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { startHarness, type Harness } from "../../__tests__/support/host.ts";
import { observedSessionDataOf } from "../observed-session-data.ts";
import { meta, oneTurnLog, turnLog } from "@morlay/dsh-session/testing";

async function start(): Promise<Harness> {
  const harness = await startHarness();
  onTestFinished(() => harness.dispose());
  return harness;
}

describe("观测数据面的 fork", () => {
  test("切点前缀取自观测已有的内存日志，子数据面走写路径建", async () => {
    const harness = await start();
    const parent = await harness.createSession(SessionId("parent"), {
      meta: meta("parent", "/work"),
      seed: [...turnLog(0, 1), ...turnLog(6, 2)],
    });
    await harness.sessionStore.flush(parent);

    // 观测交出去的就是这两格：读好的日志 + 数据面服务（不额外读库）。
    const view = parent.readonlyView();
    const events = view.snapshotEvents();
    const observed = observedSessionDataOf(
      { header: view.header, inheritedEventCount: view.inheritedEventCount, events: [...events] },
      {
        sessionData: () => harness.app.get(SessionData),
        persistence: () => harness.app.get(SessionPersistence),
      },
    );

    const child = await observed.fork(SessionId("child"), { at: SessionSeq(5) });

    expect(child.header.isSeeded, "子会话的头是 seeded").toBe(true);
    expect(child.inheritedEventCount, "继承前缀长度 = 切点 + 1").toBe(6);
    const childEvents = child.snapshotEvents();
    expect(childEvents.slice(0, 6), "切点及之前的每一条都与父会话相同").toEqual(events.slice(0, 6));
    const marker = childEvents[6];
    expect(marker?.type, "切点之后先落一条继承标记").toBe("session/end-seed");
    expect(marker?.type === "session/end-seed" ? marker.data.inherited : undefined).toBe(true);

    // 子数据面是 `sessionData.create` 建的：落盘行已经在了（写路径看得到它）。
    const handle = await harness.app.get(SessionPersistence).open(SessionId("child"), "read");
    const stored = await handle.read();
    await handle.close();
    expect(
      stored.events.map((event) => event.seq),
      "子会话的日志已落库且从 0 连续",
    ).toEqual(Array.from({ length: stored.events.length }, (_value, index) => index));
  });

  test("数据面缺席时原样抛上游的错误", async () => {
    const harness = await start();
    const observed = observedSessionDataOf(
      {
        header: meta("no-service", "/work"),
        inheritedEventCount: SessionLogOffset(0),
        events: oneTurnLog(),
      },
      {
        sessionData: () => undefined,
        persistence: () => harness.app.get(SessionPersistence),
      },
    );

    // 0.3.0 起数组数据面的 `fork` 恒拒（与绑不绑服务无关）：绑了不 serve 状态的那格也一样——`fork` 是
    // 持久化写路径的事，数组实现不做。文案与域码都按上游真实报错钉（`SESSION_DATA_SERVICE_UNAVAILABLE`）。
    const attempt = (): ReturnType<typeof observed.fork> =>
      observed.fork(SessionId("child"), { at: SessionSeq(0) });
    await expect(attempt()).rejects.toMatchObject({ code: "SESSION_DATA_SERVICE_UNAVAILABLE" });
    await expect(attempt()).rejects.toThrow(/array data does not implement fork/u);
  });
});
