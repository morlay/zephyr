// `subagent` 域的装配：`SubagentRegistryDefault` 接管上游 `SubagentRuntime`，
// `resolveMaxDepth` 的三条分支（默认 / 显式 / provider 自管）都落在这里。
//
// 归本包：`Subagents` 的契约与适配行都在 `dsh-agent-loop`；装配里要的沙箱与工作目录是
// **下游**（agent-loop → sandbox 是生产边），反方向不成立，所以 spec 住这边。
import { FsSandbox, SandboxPolicyDefault } from "@morlay/dsh-sandbox";
import { Subagents } from "@morlay/dsh-agent/contract";
import { WorkingDirectoryDefault, provideAgent } from "@morlay/dsh-agent";
import { SessionDataDefault, SessionStoreDefault } from "@morlay/dsh-session";
import { provideSessionProjection } from "@morlay/dsh-session/server";
import { bootstrapApplication, configure, provide } from "@morlay/zephyr";
import { AppEnv, RemoteHandlersDefault } from "@morlay/zephyr-app";
import { describe, expect, test, type AppEnvFixture } from "@morlay/zephyr-app/testing";
// 细分行只在 provideAgentLoop() 内部组合（不转出）：按相对路径取。
import { provideSubagent } from "../subagent.provide.ts";

/**
 * 运行环境替身：`WorkingDirectoryDefault` 的起始目录与沙箱兜底根都取自它
 * （环境事实只有一个来源：不读进程 cwd）。
 */

/** 起一套带 working-directory 的真栈。 */
async function boot(
  appEnv: AppEnvFixture,
): Promise<{ app: Awaited<ReturnType<typeof bootstrapApplication>> }> {
  const app = await bootstrapApplication({
    providers: [
      // 数据面必须先于投影注册表发布：上游 `SessionProjectionRegistry.inject` 里有 `sessionData`
      // （`fromCordis` 按装配期 store 判），而适配行这条依赖边框架排不出来——只能靠清单最前。
      SessionDataDefault,
      ...provideSessionProjection(),

      SessionStoreDefault,
      { provide: AppEnv, useValue: appEnv },
      ...provideAgent(),
      ...provide([SandboxPolicyDefault])(
        configure(SandboxPolicyDefault, {
          mode: "workspace-write",
          workspaceRoot: appEnv.values.dataDir,
        }),
      ),
      FsSandbox,
      WorkingDirectoryDefault,
      // `provideSubagent` 带 `remote.subagents` 的宿主面（要一张 wire handler 表）。
      RemoteHandlersDefault,
      ...provideSubagent(),
    ],
    timeoutMs: 8_000,
  });
  // 卸载跟着 fixture 的清理链走（它跑在「删临时目录」之前；`onTestFinished` 更晚，见 `fixtures.ts`）。
  appEnv.onCleanup(() => app.dispose().catch(() => {}));
  return { app };
}

describe("subagent 域", () => {
  test(
    "装配后 Subagents 可解析，resolveMaxDepth 按三分支取值",
    { timeout: 20_000 },
    async ({ appEnv }) => {
      const { app } = await boot(appEnv);

      const subagents = app.get(Subagents);
      expect(typeof subagents.resolveMaxDepth).toBe("function");

      // 未显式给值 → 配置默认（上游 Config 默认 1）。
      expect(subagents.resolveMaxDepth()).toBe(1);
      // 显式值原样返回。
      expect(subagents.resolveMaxDepth(3)).toBe(3);
      // provider 自管深度时不设上限。
      expect(subagents.resolveMaxDepth("provider-managed")).toBeUndefined();
    },
  );
});
