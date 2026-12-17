// 截断之后内存里的三层缓存都要失效。这条用例钉的是**第三层**（转发视图），另两层（快照、按投影定义记的
// 折叠结果）由 `rewind` 的读回用例间接覆盖。
//
// 为什么这层单独钉：投影的 cell 按 `session.readonlyView()` 这个对象缓存（上游 `session-projection` 的
// `registration.cells: WeakMap<ReadonlySessionData, UnitCell>`），增量推进的判据是
// `cell.observedSeq >= 本轮要折到的 seq` 就返回。截断让 seq 回退，`observedSeq` 仍比新日志长，于是截断之后
// 新写的事件永远折不进投影——真机上的表现是「消息发出去了、一直排队、不到 LLM」，而库里日志是对的。
//
// 断言「视图换了对象」而不是「投影折对了」，是因为真的投影服务要整条 cordis 装配才起得来；
// 而「换视图」正是让它重折的唯一手段（cell 查不到就按当前日志全量折）。
//
// 另一层是上游 `Session.deriveMessages()` 的缓存（`derived` / `derivedNodes` / `derivedGeneration`）：它只在
// `surface.contentGeneration` 变号时重建，而截断把 generation 归零等于退回缓存记着的旧值——普通会话截断前
// 正是 0，缓存不失效、`derivedNodes` 又大于截断后的 `nodes.length`，于是返回的仍是含被截掉消息的旧派生。
// 真机表现是 rewind 后上一条消息仍被发给模型。
import {
  ArraySessionData,
  Session,
  checkSessionLog,
  detachedSessionDataBinding,
} from "@morlay/dsh-session";
import { SessionId, SessionLogOffset } from "@morlay/dsh-session/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { meta, userMessage } from "@morlay/dsh-session/testing";
import { truncateLiveSession } from "../store/live-log.ts";

function textsOf(messages: ReturnType<Session["deriveMessages"]>): string[] {
  return messages.map((message) =>
    message.content.map((block) => (block.type === "text" ? block.text : "")).join(""),
  );
}

function liveSession(): Session {
  const log = checkSessionLog(
    SessionId("s1"),
    meta("s1", "/a"),
    [],
    SessionLogOffset(0),
    "snapshot",
  );
  // 数据要绑一格数据面服务（上游 0.2.3-alpha.4 起）：这份用例不读投影，绑不 serve 状态的那格。
  return Session.fromData(new ArraySessionData(log, detachedSessionDataBinding()), {
    mode: "create",
  });
}

describe("截断之后的内存缓存", () => {
  test("转发视图换新：它不换，投影的 cell 就折不到截断之后写进来的事件", () => {
    const live = liveSession();
    live.append("turn/start", { turn: 1 });
    live.append("step/start", { turn: 1, step: 1 });
    // 取一次视图：这就是投影 cell 的缓存键。
    const before = live.readonlyView();

    truncateLiveSession(live, 1);

    expect(live.readonlyView()).not.toBe(before);
  });

  test("截断之后视图读到的是短日志（换新不是为了新而新）", () => {
    const live = liveSession();
    live.append("turn/start", { turn: 1 });
    live.append("step/start", { turn: 1, step: 1 });
    truncateLiveSession(live, 1);
    live.append("turn/end", { turn: 1, reason: { kind: "interrupted" } });

    expect(
      live
        .readonlyView()
        .snapshotEvents()
        .map((event) => event.type),
    ).toEqual(["turn/start", "turn/end"]);
  });

  test("派生消息缓存失效：截断之后只返回保留段的消息", () => {
    const live = liveSession();
    live.append("user/message", userMessage(0, "m0", "第一条").data, { surfaceOp: "append" });
    live.append("user/message", userMessage(1, "m1", "第二条").data, { surfaceOp: "append" });
    // 先折一次：上游 `Session` 把 `derived` / `derivedNodes` / `derivedGeneration` 记在实例上。
    expect(textsOf(live.deriveMessages())).toEqual(["第一条", "第二条"]);

    truncateLiveSession(live, 1);

    expect(textsOf(live.deriveMessages())).toEqual(["第一条"]);
  });
});
