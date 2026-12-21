// 这一行的局部闭环：它 + 它要的真依赖（fs / 工作目录 / 投影注册表 / 系统提示）。
//
// 它没有自己的契约面（挂在系统提示装配上），所以判据是「依赖真的都满足、行装得上」——
// 它 inject 的两个服务（`SessionProjections` / `WorkingDirectory`）与上游要的 `systemPrompt`
// 都在同一装配里就位，`AgentInstruction` 才不会在 apply 期挂掉。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalFileSystem } from "@deepseek-ai/dsh-fs-local";
import { AgentDirectoryDefault, SystemPromptDefault } from "@morlay/dsh-agent";
import { provideAgentInstruction } from "@morlay/dsh-agent-instruction";
import { Fs } from "@morlay/dsh-fs/contract";
import { SessionProjections } from "@morlay/dsh-session/contract";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
// 契约（`WorkingDirectory`）走 `/contract`；默认实现 `WorkingDirectoryDefault` 随包根
// （装配面经 `provideAgentServer()` 装它，换值 `configure(WorkingDirectoryDefault, { defaultDirectory })`）——包根不再聚合契约面。
import { WorkingDirectory } from "@morlay/dsh-agent/contract";
import { WorkingDirectoryDefault } from "@morlay/dsh-agent";
import {
  provide,
  bootstrapApplication,
  Injectable,
  type App,
  type Context,
  configure,
} from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";

/** 测试内的 fs：上游本地文件系统经 `fromCordis` 接管到本仓契约令牌。 */
@Injectable()
class LocalFs extends fromCordis(Fs, LocalFileSystem) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}

async function boot(): Promise<App> {
  const root = await mkdtemp(join(tmpdir(), "dsh-agent-instruction-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const app = await bootstrapApplication({
    providers: [
      // 数据面（`sessionData`）排第一条：上游 `SessionProjectionRegistry.inject` 里就有它
      // （`fromCordis` 按装配期 store 判），而适配行这条依赖边框架排不出来。
      ...provideSession(),
      ...provideSessionProjection(),

      LocalFs,
      AgentDirectoryDefault,
      SystemPromptDefault,
      ...provide([WorkingDirectoryDefault])(
        configure(WorkingDirectoryDefault, { defaultDirectory: root }),
      ),
      ...provideAgentInstruction(),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return app;
}

describe("agent 指令行", () => {
  test("依赖都在同一装配里就位，行装得上", { timeout: 20_000 }, async () => {
    const app = await boot();
    // 它 inject 的两个服务 + 上游要的系统提示。
    expect(app.get(Fs)).toBeDefined();
    expect(app.get(WorkingDirectory)).toBeDefined();
    expect(app.get(SessionProjections)).toBeDefined();
  });
});
