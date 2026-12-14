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
import {
  ArraySessionData,
  Session,
  checkSessionLog,
  detachedSessionDataBinding,
} from "@morlay/dsh-session";
import { SessionId, SessionLogOffset } from "@morlay/dsh-session/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { meta } from "@morlay/dsh-session/testing";
import { truncateLiveSession } from "../store/live-log.ts";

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
});
