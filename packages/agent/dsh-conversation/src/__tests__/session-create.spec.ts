/**
 * 建会话的**整包装配**回归：连开两个会话不能撞 prompt 段落。
 *
 * 真机上第一次 `sessions.create({})` 就失败：
 *
 * ```
 * prompt section "context:file-reference" is already registered
 * ```
 *
 * 报错落在 `PromptLayer` 的 **global 层**分支——说明注册方（上游 `file-reference-local` 在
 * `agent.ctx.inject([...])` 里注册的那个段落）拿到的 ctx，`scopeOf` 读不到 agent 的 scope 标记。
 * 各包自己的 spec 装不出这个问题（它们只装自己那几行），所以在**本包自己那份整装**上判
 * （清单见 `./support/host.ts`，与 apps 的那份等价但只含本包的依赖域）。
 */
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Agents } from "@morlay/dsh-agent/contract";
import { SessionId } from "@morlay/dsh-session/contract";
import { describe, test } from "@morlay/dsh-conversation/testing";
import { mountConversationHost } from "./support/host.ts";

describe("整包装配下建会话", { timeout: 180_000 }, () => {
  test("连续 create 两个会话：都不撞 prompt 段落", async ({ appEnv }) => {
    // 数据根与会话的 cwd 都走 tmpdir：默认的 `<cwd>/.dsh-store` 是开发者真实的库，
    // 而会话 cwd 指到仓库会让上游的 file-reference 去扫真实工作区。
    const dataDir = appEnv.values.dataDir;
    const workdir = join(dataDir, "cwd");
    await mkdir(workdir, { recursive: true });
    const host = await mountConversationHost(join(dataDir, "data"));
    // 卸载登记到 fixture 的清理链：它跑在「删临时目录」**之前**。写成 `onTestFinished(() => host.dispose())`
    // 会晚于删目录（实测），dispose 的会话落盘就把 `data/sessions/` 写回已删除的根，留下 `zephyr-spec-*` 残骸。
    appEnv.onCleanup(() => host.dispose());
    const app = host.app;

    // 直接走 `agents.create`：撞名发生在**建 agent** 那一步（上游 `file-reference-local` 在
    // `agent.ctx.inject(...)` 里注册 prompt 段落），与 wire 上的准入策略无关。
    const agents = app.get(Agents);
    const spawn = async (): Promise<void> => {
      // 会话身份由调用方铸（上游 0.2.3 去掉了 `sessions.prepare()`：它只做「预留一个 id」）。
      const id = SessionId(`session-create-${randomUUID()}`);
      await agents.create({
        sessionId: id,
        agentOptions: { provider: "deepseek-official", model: "deepseek-flash" },
        meta: { cwd: workdir },
      });
    };

    await spawn();
    // 第二个 agent 注册同名段落时撞：报错落在 `PromptLayer` 的 **global 层**分支。
    await spawn();
  });
});
