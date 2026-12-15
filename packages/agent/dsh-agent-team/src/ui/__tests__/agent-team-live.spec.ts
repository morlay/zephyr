// 智能体团队开关的**全链路**判据（宿主 + wire + 浏览器半都真跑）。
//
// 钉的是用户直接看见的那件事：开关打开之后，宿主侧的 `agentTeam` 投影（浏览器
// `useProjection('agentTeam')` 读的就是它）必须跟着翻。`__tests__/team.spec.ts` 只钉了宿主侧直调
// `setEnabled`；浏览器到宿主的那段 wire 往返断在哪测不出来——症状是"点了不回显 / 刷新后才对"。
//
// 宿主栈用本包自己那套（`team.spec.ts` 的清单 + wire 四行），不借别的域的端点行：
// 团队开关的 remote 只需要会话数据面，不需要对话域的端点面。
//
// **node 项目**（不是 `.spec.dom.ts`）：它打真网络，而 dom 项目的 `setup.ui.ts` 把 `fetch` 换成立刻 503
// 的桩、happy-dom 的 WebSocket 又固定带 `Origin: http://localhost:<页面端口>`（跨源，宿主信任围栏 403），
// 真 wire 在那边一条都发不出去。界面那半的装配（`provideUi()` + 开关注册）由
// `agent-team-toggle.spec.dom.ts` 判。
import { AppEnv } from "@morlay/zephyr-app";
import { provide, without } from "@morlay/zephyr";
import { createTestingAppEnv } from "@morlay/zephyr-app/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { provideAgent, WorkingDirectoryDefault } from "@morlay/dsh-agent";
import { Agents } from "@morlay/dsh-agent/contract";
import { provideAgentLoop } from "@morlay/dsh-agent-loop";
import { SessionProjections } from "@morlay/dsh-session/contract";
import {
  provideSession,
  provideSessionProjection,
  provideSessionQuerySqlite,
} from "@morlay/dsh-session/server";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { provideSessionPersistence } from "@morlay/dsh-session-persistence";
import { provideSubprocess } from "@morlay/dsh-subprocess/server";
import { TerminalDefault, provideShellServer } from "@morlay/dsh-shell/server";
import { SandboxPolicyDefault, provideSandbox } from "@morlay/dsh-sandbox";
import {
  configureWebStartup,
  provideApiGateway,
  provideConnection,
  provideMuxServer,
  provideRemoteAccess,
  provideTypert,
  provideWeb,
  WebServer,
} from "@morlay/zephyr-app/testing";
import { TypertGateway } from "@morlay/zephyr-app/contract";
import {
  ClientConnectionDefault,
  muxTransport,
  provideClientConnection,
  provideClientRemote,
  RemoteDefault,
} from "@morlay/zephyr-app/ui";
import { ConfigFormsInMemory, provideClientRemoteGroups } from "@morlay/zephyr-app/ui";
import { LocaleDefault, SlotsDefault } from "@morlay/zephyr-ui/ui";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished, vi } from "vitest";
import { provideAgentTeam } from "../../server/agent-team.provide.ts";
import { provideAgentTeamUi } from "../agent-team.provide.ts";

const SESSION_ID = SessionId("team-live");

/** `remote.agentTeams` 上本 spec 要调的那一面（按 descriptor 动态挂上去的 namespace）。 */
interface AgentTeamsFace {
  setEnabled(sessionId: string, enabled: boolean): Promise<{ ok: boolean }>;
}

/**
 * 判一个值是不是 `remote.agentTeams` 那一面。
 * @param value - 按名字读到的 namespace 面。
 * @returns `setEnabled` 可调用时为 `true`。
 */
function isAgentTeamsFace(value: unknown): value is AgentTeamsFace {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "setEnabled") === "function"
  );
}

describe("智能体团队开关（真宿主 + 真浏览器半）", { timeout: 120_000 }, () => {
  test("浏览器调 remote.agentTeams.setEnabled 之后，宿主的 agentTeam 投影翻过来", async () => {
    const root = await mkdtemp(join(tmpdir(), "dsh-agent-team-live-"));
    onTestFinished(() => rm(root, { recursive: true, force: true }));

    const host = await bootstrapApplication({
      providers: [
        // wire：`/api` 的 rpc 与 `/api/remote.mux` 的 upgrade（浏览器的事件流走它）。
        // 随机端口：`WebStartup` 的端口只从配置面来，并行 spec 才不会互相抢。
        ...provideWeb(configureWebStartup({ port: 0 })),
        ...provideConnection(),
        ...provideRemoteAccess(),
        ...provideTypert(),
        ...provideApiGateway(),
        ...provideMuxServer(),
        // 会话数据面（团队开关挂在会话的子代理树根上）。
        ...provideSessionPersistence(),
        ...provideSession(),
        ...provideSessionProjection(),
        ...provideSessionQuerySqlite(),
        { provide: AppEnv, useValue: createTestingAppEnv({ root: root }) },
        ...provideAgent(),
        ...provideAgentLoop(),
        ...provideSubprocess(),
        ...provideShellServer(without(TerminalDefault)),
        ...provideSandbox(
          configure(SandboxPolicyDefault, { mode: "workspace-write", workspaceRoot: root }),
        ),
        ...provide([WorkingDirectoryDefault])(),
        // 被测域：团队两行 + 那份 remote descriptor。
        ...provideAgentTeam(),
      ],
      timeoutMs: 60_000,
    });
    onTestFinished(() => host.dispose().catch(() => {}));
    const origin = `http://127.0.0.1:${String(host.get(WebServer).port)}`;

    const handle = await host.get(Agents).create({
      sessionId: SESSION_ID,
      meta: { cwd: root },
    });
    const session = handle.agent.session;

    const client = await bootstrapApplication({
      providers: [
        ...provideClientConnection(configure(ClientConnectionDefault, { origin })),
        ...provideClientRemote(),
        // 组的挂载归装载行（生产链里也是这一行）：`agentTeams` 那组的客户端形态由 `provideAgentTeamUi()` 给。
        ...provideClientRemoteGroups(),
        // `provideUi()`（全量清单）装不上：`ShortcutsDefault` → `LayoutDefault` 那串要 `document`，装了它
        // 这条 spec 就只能搬进 dom 项目，而那边禁真网络（见文件头）。本用例断的是 wire 往返，
        // `AgentTeamUi` 只注入 `slots` / `locale`（`locale` 还要 `configForms`），给这两行就够。
        SlotsDefault,
        ConfigFormsInMemory,
        LocaleDefault,
        ...provideAgentTeamUi(),
      ],
      timeoutMs: 30_000,
    });
    onTestFinished(() => client.dispose().catch(() => {}));
    client.get(RemoteDefault).useTransport(
      muxTransport(
        () => ({
          openWebSocket: (path: string) =>
            new WebSocket(`${origin.replace(/^http/u, "ws")}${path}`),
        }),
        (input, init) => fetch(`${origin}${new URL(String(input), origin).pathname}`, init),
      ),
    );

    // 事件流先就位：否则宿主推了也没人收。
    await vi.waitFor(
      () => expect(host.get(TypertGateway).hasLiveClient(), "浏览器的事件流要先就位").toBe(true),
      { timeout: 30_000 },
    );

    // 那份 descriptor 由装载行按客户端形态挂：等 `remote.agentTeams` 真的发布出来。
    // `RemoteClient` 契约不列 namespace（它们是按 descriptor 动态挂上去的）：按名字取那一面。
    const agentTeamsOf = (): AgentTeamsFace | undefined => {
      const face: unknown = Reflect.get(client.get(RemoteDefault), "agentTeams");
      return isAgentTeamsFace(face) ? face : undefined;
    };
    await vi.waitFor(
      () => expect(agentTeamsOf(), "remote.agentTeams 要由装载行按客户端形态挂上").toBeDefined(),
      { timeout: 30_000 },
    );
    const agentTeams = agentTeamsOf();

    const enabledOf = (): boolean =>
      host.get(SessionProjections).snapshot(session).values["agentTeam"]?.enabled === true;
    expect(enabledOf(), "默认关").toBe(false);

    const response = await agentTeams?.setEnabled(String(SESSION_ID), true);
    expect(response?.ok, "写入要被宿主接受").toBe(true);
    await vi.waitFor(() => expect(enabledOf(), "宿主投影跟着翻").toBe(true), { timeout: 30_000 });

    await agentTeams?.setEnabled(String(SESSION_ID), false);
    await vi.waitFor(() => expect(enabledOf(), "关掉也跟着翻").toBe(false), { timeout: 30_000 });
  });
});
