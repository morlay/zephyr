// 钉住本地补丁（`vendor/patches/ptc-runtime/ptc-runtime-node/wait-tool-exempt-deadline.patch`）的语义：
// 程序里调等待类工具（`tools.wait_agent`）挂起期间，`run_code` 的 deadline 暂停；普通慢工具照旧超时。
//
// 走真装配：真 `NodePtcRuntimeService` + 真子进程（同 ptc.spec.ts 的 boot 面），只把工作区根换成
// 临时目录；子进程跑源码面 `process.ts`，所以按部署接缝注入 `DSH_SOURCE_LOADER`。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import NodePtcRuntimeService from "@deepseek-ai/dsh-ptc-runtime-node";
import {
  AgentScopedRows,
  AgentScopedRowsDefault,
  SystemPromptDefault,
  ToolRegistryDefault,
} from "@morlay/dsh-agent";
import { providePtc } from "@morlay/dsh-ptc";
import {
  provideSandbox,
  SandboxPolicyDefault,
  ToolBash,
  ToolFs,
  ToolFsSearch,
} from "@morlay/dsh-sandbox";
import { SessionDataDefault } from "@morlay/dsh-session";
import { provideSessionProjection } from "@morlay/dsh-session/server";
import { provideShellServer, TerminalDefault } from "@morlay/dsh-shell/server";
import { provideSubprocess } from "@morlay/dsh-subprocess/server";
import { bootstrapApplication, configure, without, type App, type Context } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";

// 子进程的源码面转译器入口（本地补丁 `source-loader.patch` 的 `DSH_SOURCE_LOADER` 接缝）。
const LOADER = pathToFileURL(
  fileURLToPath(new URL("../../../../boot/dsh-oxc-node/register.mjs", import.meta.url)),
).href;

async function boot(): Promise<App> {
  // 部署接缝：子进程跑源码面 `process.ts`，宿主读 `DSH_SOURCE_LOADER`；用例结束还原（模块级共享的 worker）。
  const previousLoader = process.env.DSH_SOURCE_LOADER;
  process.env.DSH_SOURCE_LOADER = LOADER;
  onTestFinished(() => {
    if (previousLoader === undefined) delete process.env.DSH_SOURCE_LOADER;
    else process.env.DSH_SOURCE_LOADER = previousLoader;
  });
  const root = await mkdtemp(join(tmpdir(), "dsh-ptc-wait-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const app = await bootstrapApplication({
    providers: [
      SessionDataDefault,
      ...provideSessionProjection(),
      ...provideSubprocess(),
      ...provideShellServer(without(TerminalDefault)),
      ...provideSandbox(
        configure(SandboxPolicyDefault, { mode: "danger-full-access", workspaceRoot: root }),
        without(ToolBash),
        without(ToolFs),
        without(ToolFsSearch),
      ),
      SystemPromptDefault,
      ToolRegistryDefault,
      AgentScopedRowsDefault,
      ...providePtc(),
    ],
    timeoutMs: 30_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return app;
}

/** 拿运行时那一行：装进 agent 的 scope 之后从 scope 读（同 ptc.spec.ts 的读法）。 */
async function ptcOf(app: App): Promise<NodePtcRuntimeService> {
  const scope = contextOf(app.ctx).extend();
  await app.get(AgentScopedRows).install(scope);
  const runtime = scope.get("ptcRuntime");
  if (!(runtime instanceof NodePtcRuntimeService)) throw new Error("ptc spec：scope 上没有真 ptcRuntime");
  return runtime;
}

/**
 * 把 `App.ctx` 交成本仓的 `Context` 面（同 ptc.spec.ts：同一个运行期对象、两份类型面）。
 * @param value - `app.ctx`。
 * @returns 同一个 ctx 的完整面。
 * @throws Error 缺成员时抛。
 */
function contextOf(value: unknown): Context {
  if (isZephyrContext(value)) return value;
  throw new Error("ptc spec：app.ctx 缺 cordis 的 ctx 面（plugin / effect / get / provide / on / emit）");
}

function isZephyrContext(value: unknown): value is Context {
  if (typeof value !== "object" || value === null) return false;
  return ["plugin", "effect", "get", "provide", "on", "emit"].every(
    (name) => typeof Reflect.get(value, name) === "function",
  );
}

/** 慢工具：等 `delayMs` 再返回，模拟 `wait_agent` 的长等待。 */
function slow(delayMs: number): () => Promise<string> {
  return async () => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return "done";
  };
}

describe("wait 类工具的 deadline 豁免", () => {
  test(
    "`tools.wait_agent` 的挂起等待不计入 run_code 的 deadline",
    { timeout: 60_000 },
    async () => {
      const app = await boot();
      const runtime = await ptcOf(app);
      const spec = runtime.resolve({
        program: "const r = await tools.wait_agent({});\nr",
        bindings: [{ global: "tools", functions: { wait_agent: slow(5_000) } }],
        timeoutMs: 3_000,
      });
      const result = await runtime.run(spec);
      expect(result.error).toBeUndefined();
      expect(result.value).toBe("done");
    },
  );

  test(
    "等待结算后按剩余时间继续扣（暂停不是永久失效）",
    { timeout: 60_000 },
    async () => {
      const app = await boot();
      const runtime = await ptcOf(app);
      const spec = runtime.resolve({
        program: "const a = await tools.wait_agent({});\nconst b = await tools.slow_tool({});\nb",
        bindings: [
          {
            global: "tools",
            functions: { wait_agent: slow(2_000), slow_tool: slow(5_000) },
          },
        ],
        timeoutMs: 3_000,
      });
      const result = await runtime.run(spec);
      expect(result.error?.kind).toBe("timeout");
      expect(result.error?.message).toContain("during execution");
    },
  );

  test(
    "普通慢工具仍计入 deadline（对照）",
    { timeout: 60_000 },
    async () => {
      const app = await boot();
      const runtime = await ptcOf(app);
      const spec = runtime.resolve({
        program: "const r = await tools.slow_tool({});\nr",
        bindings: [{ global: "tools", functions: { slow_tool: slow(5_000) } }],
        timeoutMs: 3_000,
      });
      const result = await runtime.run(spec);
      expect(result.error?.kind).toBe("timeout");
      expect(result.error?.message).toContain("during execution");
    },
  );
});
