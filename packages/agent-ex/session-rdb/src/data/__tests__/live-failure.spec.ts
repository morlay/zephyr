import {
  ArraySessionData,
  Session,
  checkSessionLog,
  detachedSessionDataBinding,
} from "@morlay/dsh-session";
import { SessionEvents } from "@morlay/dsh-session/contract";
import { SessionId, SessionLogOffset } from "@morlay/dsh-session/contract";
import { describe, expect, storedEventOf, test } from "@morlay/session-rdb/testing";
import { meta, oneTurnLog } from "@morlay/dsh-session/testing";
import {
  createCtx,
  mountOnto,
  type MountedContext as Context,
} from "../../__tests__/support/base.ts";

async function mount(): Promise<{ ctx: Context; dispose: () => Promise<void> }> {
  const ctx = createCtx();
  const fiber = await mountOnto(ctx, { config: { type: "sqlite", path: ":memory:" } });
  // 装配点返回的那份 ctx：服务的类型面在装配之后才成立，用返回值而不是造 ctx 的那个变量。
  return { ctx: fiber.ctx, dispose: () => fiber.dispose() };
}

interface LogEntry {
  type: string;
  message: string;
}

// ctx.logger 的默认 exporter 阈值是 INFO，这里挂一个收 warn 及以上（含 error）的 exporter。
function captureLogs(ctx: Context): LogEntry[] {
  const entries: LogEntry[] = [];
  ctx.logger.exporter({
    levels: { default: 3 },
    export: (message) => {
      entries.push({ type: message.type, message: String(message.args[0]) });
    },
  });
  return entries;
}

async function waitFor(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200 && !condition(); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

// 先落库一个 cwd=/a 的会话，再用同名不同 cwd 的实时会话触发 id 冲突（`ensureHandle` 失败）。
//
// 实时会话这里用**数组数据**造（`ArraySessionData`，上游为「把已读日志折成数据」留的那条路）：
// 走 `sessionData.create` 的会话在建的时候就已经拿到写句柄，撞 id 会在那一步直接抛
// `SessionAlreadyExistsError`，到不了「建好之后才发现库里的行不同源」这条失败态。
async function failingLiveSession(ctx: Context) {
  const handle = await ctx.sessionPersistence.create(meta("s1", "/a"));
  await handle.append(oneTurnLog());
  await handle.close();
  const log = checkSessionLog(
    SessionId("s1"),
    meta("s1", "/b"),
    [],
    SessionLogOffset(0),
    "snapshot",
  );
  // 数据要绑一格数据面服务（上游 0.2.3-alpha.4 起）：这份用例不读投影，绑不 serve 状态的那格。
  const live = Session.fromData(new ArraySessionData(log, detachedSessionDataBinding()), {
    mode: "create",
  });
  ctx.sessions.enter(live);
  ctx.sessions.announce(live);
  return live;
}

describe("live 会话的持久化失败态", () => {
  // 失败后 fail loud：记账一条 error（不再只 warn 一次就算了），事件不再进内存缓冲，
  // flush 把失败抛回上游——原先「聊了一整轮、重启后全丢，内存里还留一份无界副本」的形态消失。
  test("初始化失败后丢弃后续事件并让 flush 报错", async () => {
    const { ctx, dispose } = await mount();
    try {
      const logs = captureLogs(ctx);
      const live = await failingLiveSession(ctx);
      await waitFor(() => logs.some((entry) => entry.type === "error"));

      const error = logs.find((entry) => entry.type === "error");
      expect(error?.message).toContain("will not be persisted");

      // 走令牌而不是事件名字符串：`EventEmitter` 依赖装配期注入的 ctx（`onInit` 填 `bus`），
      // 所以这里按它自己的生命周期把 ctx 交给它，再 emit。
      const appended = new SessionEvents.SessionEvent();
      appended.onInit(ctx);
      appended.emit(live, storedEventOf(oneTurnLog()[0]));
      await waitFor(() => logs.some((entry) => entry.message.includes("dropping events")));
      expect(logs.map((entry) => entry.message).join("\n")).toContain("dropping events");

      await expect(ctx.sessions.flush(live)).rejects.toThrow();
    } finally {
      await dispose();
    }
  });
});
