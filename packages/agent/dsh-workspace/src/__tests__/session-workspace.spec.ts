// `SessionWorkspace` 接缝：新会话进入存储（`session/created`）之后归属到它的 cwd 对应的工作区并广播。
//
// 观察面是 **wire**（`workspace/follow` 的帧）：会话挂到 workspace 之后要有一条 `upsert`，
// 否则页面上那个工作区下不会出现新会话行。这样既不需要读 broadcaster 的实现，
// 也不需要知道帧是怎么被推出来的。
import { bootstrapApplication } from "@morlay/zephyr";
import { RemoteHandlers } from "@morlay/zephyr-app";
import { RemoteHandlersDefault, provideRemoteGroups } from "@morlay/zephyr-app";
import { Session, SessionStoreDefault, detachedSessionDataBinding } from "@morlay/dsh-session";
import { Sessions, SessionWorkspace, SessionId } from "@morlay/dsh-session/contract";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
// 上游 0.2.3 把「造会话」拆成数据面三步（`SessionData` → `Session.fromData` → `enter` / `announce`）。
import { buildSessionHeader, checkSessionLog, SessionLogOffset } from "@deepseek-ai/dsh-session";
import { ArraySessionData } from "@deepseek-ai/dsh-session-data";
import { SessionWorkspaceAttach } from "../server/session-workspace-attach.ts";
import { SessionWorkspaceHost } from "../server/session-workspace.host.ts";
import { WorkspaceBroadcaster } from "../workspace-broadcaster.service.ts";
import { WorkspaceControllerRow } from "../server/workspace.endpoint.ts";
import { FakeWorkspaceRegistry, workspaceOf } from "@morlay/dsh-workspace/testing";

/** 一条 follow 帧：本文件只读 `type` 与 `workspace` 的两个字段。 */
interface FollowFrame {
  readonly type?: string;
  readonly workspace?: { readonly workspaceId?: string; readonly sessionIds?: readonly string[] };
}

/** wire 上的帧是 `unknown`；按判别式收窄，不靠类型断言。 */
function isFollowFrame(value: unknown): value is FollowFrame {
  return typeof value === "object" && value !== null && "type" in value;
}

/** 订阅 `workspace/follow`（经 wire），收集它推出来的帧。 */
class FollowProbe {
  readonly frames: FollowFrame[] = [];

  private readonly controller = new AbortController();

  constructor(handlers: RemoteHandlers) {
    const source = handlers.stream("workspace/follow", {}, this.controller.signal);
    if (source === undefined) return;
    const iterator = source[Symbol.asyncIterator]();
    void (async () => {
      for (;;) {
        const next = await iterator.next();
        if (next.done === true) return;
        if (isFollowFrame(next.value)) this.frames.push(next.value);
      }
    })();
  }

  /** 除 baseline 之外的增量帧。 */
  get upserts(): FollowFrame[] {
    return this.frames.slice(1);
  }

  stop(): void {
    this.controller.abort();
  }
}

/** 等一轮宏任务：`attachCreated` 是异步的（resolveByPath / attachSession），事件回调不等它。 */
async function tick(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * 一条刚进入存储的会话：只造 `Session` 需要的两样（header + 空日志），数据面绑分离的一格（不落盘）。
 * @param id - 会话身份。
 * @param cwd - 会话 header 的 cwd（空串表示不给 cwd）。
 * @param origin - 会话来源（`subagent` 等）。
 * @returns 会话对象（`session/created` 的载荷）。
 */
function createdSessionOf(id: string, cwd: string, origin?: "subagent" | "side"): Session {
  const header = buildSessionHeader(SessionId(id), {
    ...(cwd === "" ? {} : { cwd }),
    ...(origin === undefined ? {} : { origin }),
  });
  const log = checkSessionLog(header.id, header, [], SessionLogOffset(0), "detached");
  return Session.fromData(new ArraySessionData(log, detachedSessionDataBinding()), {
    mode: "create",
  });
}

interface Booted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly target: SessionWorkspace;
  readonly registry: FakeWorkspaceRegistry;
  readonly stream: FollowProbe;
}

/**
 * 把一条会话送进上游会话存储：`enter` + `announce` 就是上游发 `session/created` 的那一步（契约面）。
 * @param app - 装配好的应用。
 * @param session - 要送入存储的会话。
 */
function announce(app: Booted["app"], session: Session): void {
  const sessions = app.get(Sessions);
  sessions.enter(session);
  sessions.announce(session);
}

async function boot(paths: string[]): Promise<Booted> {
  const app = await bootstrapApplication({
    // 真 broadcaster + 真 wire 行 + 真触发行 + 假 registry：广播通过活跃 follow 流观察。
    providers: [
      FakeWorkspaceRegistry,
      WorkspaceBroadcaster,
      // 真会话存储：`announce` 发的就是上游 `session/created`（触发行监听的那条事件）。
      SessionStoreDefault,
      SessionWorkspaceHost,
      SessionWorkspaceAttach,
      RemoteHandlersDefault,
      WorkspaceControllerRow,
      ...provideRemoteGroups(),
    ],
    timeoutMs: 8_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  // 替身的令牌是它继承的那个契约：按替身类取，拿到的就是同一个实例。
  const registry = app.get(FakeWorkspaceRegistry);
  for (const path of paths) {
    registry.rows.push(
      workspaceOf(path, (sessionId) => {
        registry.attached.push({ workspaceId: `w-${path}`, sessionId });
      }),
    );
  }
  return {
    app,
    target: app.get(SessionWorkspace),
    registry,
    stream: new FollowProbe(app.get(RemoteHandlers)),
  };
}

describe("SessionWorkspace 接缝", { timeout: 10_000 }, () => {
  test("attachCreated：cwd 解析到已注册的工作区，attach 落到 attachSession 并广播 upsert", async () => {
    const { target, registry, stream } = await boot(["/tmp/w1"]);
    await tick();
    expect(stream.frames[0]?.type).toBe("baseline");

    await target.attachCreated({ sessionId: SessionId("s1"), cwd: "/tmp/w1" });
    await tick();

    expect(registry.attached).toEqual([{ workspaceId: "w-/tmp/w1", sessionId: "s1" }]);
    expect(stream.upserts.map((frame) => frame.workspace?.workspaceId)).toEqual(["w-/tmp/w1"]);
    stream.stop();
  });

  test("attachCreated：cwd 不是已注册的工作区是空操作（不 attach、不广播）", async () => {
    const { target, registry, stream } = await boot(["/tmp/w2"]);
    await tick();

    await target.attachCreated({ sessionId: SessionId("s-orphan"), cwd: "/tmp/unregistered" });
    await tick();

    // 不按 cwd 懒创建、也不给用户造出不认识的归属：空操作是正常结果。
    expect(registry.attached).toEqual([]);
    expect(stream.upserts).toEqual([]);
  });

  test("attachCreated：cwd 缺且没有 AppEnv 起点目录时是空操作", async () => {
    const { target, registry } = await boot(["/tmp/w3"]);
    await target.attachCreated({ sessionId: SessionId("s-no-cwd") });
    await tick();
    expect(registry.attached).toEqual([]);
  });

  test("attachCreated：attach 抛错时把失败抛给调用方", async () => {
    const { target, registry } = await boot(["/tmp/w4"]);
    const [workspace] = registry.rows;
    if (workspace === undefined) throw new Error("用例要一行工作区");
    workspace.attachSession = async (): Promise<void> => {
      throw new Error("attach boom");
    };
    await expect(
      target.attachCreated({ sessionId: SessionId("s-fail"), cwd: "/tmp/w4" }),
    ).rejects.toThrow("attach boom");
  });

  test("attachCreated：会话已在别的已注册工作区时保持原归属、只补广播（不按 cwd 改挂）", async () => {
    const { target, registry, stream } = await boot(["/tmp/kept", "/tmp/cwd-other"]);
    await tick();
    expect(stream.frames[0]?.type).toBe("baseline");
    const [kept, other] = registry.rows;
    if (kept === undefined || other === undefined) throw new Error("用例要两行工作区");
    // 会话已经归属在 `/tmp/kept`（例如上游 `session/create` 指名了 workspaceId）。
    await kept.attachSession(SessionId("s-kept"));
    await tick();
    const attachedBefore = registry.attached.length;
    const upsertsBefore = stream.upserts.length;

    // cwd 指向另一个已注册工作区：不能把已归属的会话改挂过去。
    await target.attachCreated({ sessionId: SessionId("s-kept"), cwd: "/tmp/cwd-other" });
    await tick();

    expect(kept.sessionIds.map(String), "原归属保持不变").toContain("s-kept");
    expect(other.sessionIds.map(String), "不被改挂到 cwd 那个工作区").not.toContain("s-kept");
    expect(registry.attached.length, "不再挂一次到 cwd 那个工作区").toBe(attachedBefore);
    expect(stream.upserts.length, "只补一次广播").toBe(upsertsBefore + 1);
    expect(stream.upserts.at(-1)?.workspace?.workspaceId, "广播的是原归属的工作区").toBe(
      "w-/tmp/kept",
    );
    stream.stop();
  });
});

describe("SessionWorkspaceAttach（session/created 触发行）", { timeout: 10_000 }, () => {
  test("新会话按 cwd 归属到已注册工作区并广播 upsert", async () => {
    const { app, registry, stream } = await boot(["/tmp/created-1"]);
    await tick();

    announce(app, createdSessionOf("s-created", "/tmp/created-1"));
    await tick();

    expect(registry.attached).toEqual([
      { workspaceId: "w-/tmp/created-1", sessionId: "s-created" },
    ]);
    expect(stream.upserts.map((frame) => frame.workspace?.workspaceId)).toEqual([
      "w-/tmp/created-1",
    ]);
  });

  test("派生的子会话（同 cwd）跟着归属同一组并广播", async () => {
    const { app, registry, stream } = await boot(["/tmp/created-2"]);
    await tick();
    const [workspace] = registry.rows;
    if (workspace === undefined) throw new Error("用例要一行工作区");
    await workspace.attachSession(SessionId("s-parent"));
    await tick();
    const before = stream.upserts.length;

    announce(app, createdSessionOf("s-child", "/tmp/created-2"));
    await tick();

    expect(workspace.sessionIds.map(String)).toEqual(
      expect.arrayContaining(["s-parent", "s-child"]),
    );
    expect(stream.upserts.length).toBe(before + 1);
    expect(stream.upserts.at(-1)?.workspace?.sessionIds).toEqual(
      expect.arrayContaining(["s-parent", "s-child"]),
    );
  });

  test("subagent 会话不归属工作区（不进侧栏分组、不广播）", async () => {
    const { app, registry, stream } = await boot(["/tmp/created-3"]);
    await tick();

    announce(app, createdSessionOf("s-sub", "/tmp/created-3", "subagent"));
    await tick();

    expect(registry.attached).toEqual([]);
    expect(stream.upserts).toEqual([]);
  });

  test("cwd 不是已注册工作区的新会话：空操作（不 attach、不广播）", async () => {
    const { app, registry, stream } = await boot(["/tmp/created-4"]);
    await tick();

    announce(app, createdSessionOf("s-outside", "/tmp/not-a-workspace"));
    await tick();

    expect(registry.attached).toEqual([]);
    expect(stream.upserts).toEqual([]);
  });

  test("归属失败不 veto 创建（emit 不抛、不广播），失败交给行记录", async () => {
    const { app, registry, stream } = await boot(["/tmp/created-5"]);
    await tick();
    const [workspace] = registry.rows;
    if (workspace === undefined) throw new Error("用例要一行工作区");
    workspace.attachSession = async (): Promise<void> => {
      throw new Error("attach boom");
    };

    // 同步抛会 veto 创建并回滚；事件挂点里只能记录失败、不回滚会话。
    expect(() => {
      announce(app, createdSessionOf("s-fail", "/tmp/created-5"));
    }).not.toThrow();
    await tick();
    expect(stream.upserts).toEqual([]);
  });

  test("会话已在指定工作区（非 cwd 对应）时 announce：归属保持、只补广播、不改挂", async () => {
    const { app, registry, stream } = await boot(["/tmp/kept-evt", "/tmp/cwd-evt"]);
    await tick();
    expect(stream.frames[0]?.type).toBe("baseline");
    const [kept, other] = registry.rows;
    if (kept === undefined || other === undefined) throw new Error("用例要两行工作区");
    await kept.attachSession(SessionId("s-existing"));
    await tick();
    const attachedBefore = registry.attached.length;
    const upsertsBefore = stream.upserts.length;

    announce(app, createdSessionOf("s-existing", "/tmp/cwd-evt"));
    await tick();

    expect(kept.sessionIds.map(String)).toContain("s-existing");
    expect(other.sessionIds.map(String), "不被改挂到 cwd 那个工作区").not.toContain("s-existing");
    expect(registry.attached.length, "不再挂一次到 cwd 那个工作区").toBe(attachedBefore);
    expect(stream.upserts.length, "只补一次广播").toBe(upsertsBefore + 1);
    expect(stream.upserts.at(-1)?.workspace?.workspaceId).toBe("w-/tmp/kept-evt");
  });
});

describe("SessionWorkspaceAttach 的装配面", { timeout: 8_000 }, () => {
  test("缺 SessionWorkspace 提供者时装配期报错（必需注入）", async () => {
    // 只装触发行、不装 `SessionWorkspaceHost`：缺 `SessionWorkspace` 的提供者。
    const failure: unknown = await bootstrapApplication({
      providers: [FakeWorkspaceRegistry, WorkspaceBroadcaster, SessionWorkspaceAttach],
      timeoutMs: 5_000,
    }).catch((error: unknown) => error);
    expect(String(failure), "装配期必须当场报缺提供者").toMatch(/没有提供者/u);
    expect(String(failure)).toMatch(/SessionWorkspace|session-workspace/u);
  });
});
