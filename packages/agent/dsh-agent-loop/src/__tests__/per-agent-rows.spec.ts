// per-agent 装配的触发点：`@AgentScoped()` 的行由 `AgentLoopDefault` 在**每个 agent 创建时**装进它的
// `agentCtx`——不早不晚：调用方的 `setup` 跑完之后、`agent/created` 之前。
//
// 判据只有一条：**建一个 agent 就多一份**（不是装配期一份、也不是每个会话共享一份）。
import { tmpdir } from "node:os";
import { provide, without } from "@morlay/zephyr";
import { AgentScoped } from "@morlay/dsh-agent/contract";
import { Agents } from "@morlay/dsh-agent/contract";
import { provideAgent, WorkingDirectoryDefault } from "@morlay/dsh-agent";
import { SessionData } from "@morlay/dsh-session/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { provideSessionPersistence } from "@morlay/dsh-session-persistence";
import { AppEnv, RemoteHandlersDefault } from "@morlay/zephyr-app";
import { bootstrapApplication, configure, type App } from "@morlay/zephyr";
import { SandboxPolicyDefault, provideSandbox } from "@morlay/dsh-sandbox";
import { provideSubprocess } from "@morlay/dsh-subprocess/server";
import { TerminalDefault, provideShellServer } from "@morlay/dsh-shell/server";
import { describe, expect, test, type TestingAppEnv } from "@morlay/zephyr-app/testing";
import { provideAgentLoop } from "../index.ts";

/** 运行环境替身（与 `agent-loop.spec.ts` 同形）。 */
/** 每次 `onInit` 记一笔：判据是「每个 agent 一份」。 */
const installed: string[] = [];

/** 一个声明了 agent scope 的行：它会由 per-agent 装配器装进每个 agent。 */
@AgentScoped()
class AgentProbe {
  onInit(): void {
    installed.push("probe");
  }
}

/**
 * 起一个能真建 agent 的装配（会话 + 骨架 + 循环期），外加那条探针行。
 * @returns 装配结果。
 */
async function boot(appEnv: TestingAppEnv): Promise<App> {
  return await bootstrapApplication({
    providers: [
      ...provideSession(),
      ...provideSessionProjection(),
      ...provideSessionPersistence(),
      { provide: AppEnv, useValue: appEnv },
      RemoteHandlersDefault,
      ...provideAgent(),
      ...provideSubprocess(),
      ...provideShellServer(without(TerminalDefault)),
      ...provideSandbox(
        configure(SandboxPolicyDefault, { mode: "workspace-write", workspaceRoot: tmpdir() }),
      ),
      ...provide([WorkingDirectoryDefault])(),
      ...provideAgentLoop(),
      // 探针：声明了 `@AgentScoped()`，装进每个 agent 的 scope，不进应用根。
      AgentProbe,
    ],
  });
}

/** `createFromData` 契约面的数据参数（见用例里的收窄说明）。 */
type DataOfCreate = Parameters<Agents["createFromData"]>[0];

/**
 * 判一个值是不是 `createFromData` 要的数据面。
 *
 * 为什么要判：契约把数据参数投影成了本仓同名令牌 `SessionData`（上游那一面是数据面接口，见
 * `session-data.contract.ts` 的 `SessionDataUpstream`）。运行期交回的就是可写数据面，判它的写入口在不在。
 * @param value - `sessionData.create()` 交回的对象。
 * @returns 有 `append` / `flush` / `close` 为 `true`。
 */
function isWritableSessionData(value: object): value is DataOfCreate {
  return ["append", "flush", "close"].every(
    (name) => typeof Reflect.get(value, name) === "function",
  );
}

describe("per-agent 装配的触发点", () => {
  test(
    "每建一个 agent 装一次：装配期 0 份，第一个 agent 1 份，第二个 agent 2 份",
    { timeout: 60_000 },
    async ({ appEnv }) => {
      const app = await boot(appEnv);
      try {
        expect(installed, "装配期不装（它不在应用根）").toEqual([]);

        await app.get(Agents).create({
          sessionId: SessionId("per-agent-1"),
          meta: { cwd: appEnv.values.dataDir },
        });
        expect(installed, "第一个 agent 一份").toEqual(["probe"]);

        await app.get(Agents).create({
          sessionId: SessionId("per-agent-2"),
          meta: { cwd: appEnv.values.dataDir },
        });
        expect(installed, "第二个 agent 再加一份").toEqual(["probe", "probe"]);
      } finally {
        await app.dispose();
      }
    },
  );

  // `session/fork` 不走上面那条路：上游把源会话切出的子会话数据直接交给 `createFromData`。
  // 漏了这个入口时，fork 出来的会话第一轮就以 `TOOL_REGISTRY_UNAVAILABLE` 结束
  // （真机：session-1c5e9de2 / session-7e1411ed 的 turn 2）——这一轮行（PTC 根等）一份都没装上。
  test(
    "fork 走 createFromData：子会话的 agent 也装一份（否则第一轮就没有根注册表）",
    { timeout: 60_000 },
    async ({ appEnv }) => {
      const app = await boot(appEnv);
      installed.length = 0;
      try {
        expect(installed, "装配期不装").toEqual([]);
        const created = await app
          .get(SessionData)
          .create(SessionId("per-agent-forked"), { cwd: appEnv.values.dataDir });
        if (!isWritableSessionData(created))
          throw new Error("sessionData.create() 没交回可写数据面");
        await app.get(Agents).createFromData(created, { mode: "create" });
        expect(installed, "fork 出来的 agent 同样一份").toEqual(["probe"]);
      } finally {
        await app.dispose();
      }
    },
  );
});
