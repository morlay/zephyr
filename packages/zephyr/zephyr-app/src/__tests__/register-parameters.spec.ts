// `registerRemoteGroup` 的**多命名参数分派**：`upload(agent, request)` 这种 descriptor 是位置语义的方法。
//
// 判据来自真端点：`fileUploads/upload` 的 wire 是 `{ agent, request }`，而 `requestOf` 只把
// `args.request` 交出去——不按契约声明的 `parameters` 逐个取，宿主的方法永远收不到 `agent`
// （症状是每个上传都报「会话 "undefined" 没有 agent」）。
import { bootstrapApplication, inject, Injectable } from "@morlay/zephyr";
import { RemoteHandlers } from "@morlay/zephyr-app/contract";
import { RemoteHandlersDefault } from "../remote-handlers.service.ts";
import { RemoteMethod as Remote, RemoteGroup } from "@morlay/zephyr-app/contract";
import { registerRemoteGroup } from "../register.ts";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";

/** 一个两个命名参数的端点（与 `fileUploads/upload` 同形）与一个单参数的对照片。 */
@RemoteGroup({ name: "demo" })
class DemoEndpoint {
  /** 两个命名参数：`(agent, request)`。 */
  @Remote({ parameters: ["agent", "request"] })
  async upload(agent: string, request: { readonly data?: string }): Promise<unknown> {
    return { agent, data: request.data };
  }

  /** 单命名参数（省略 `parameters`）：拿到的是整个 args。 */
  @Remote()
  async stat(request: { readonly path?: string }): Promise<unknown> {
    return { path: request.path };
  }

  /**
   * 声明了取消参数（`(path, signal)`：上游 `fileReferences/list` 那种形状）。
   *
   * 读 `signal.aborted` 就是判据：形参收到 `undefined` 时这一行直接抛
   * `Cannot read properties of undefined (reading 'aborted')`——上游端点第一句常是
   * `signal.throwIfAborted()`，同一种崩法。
   * @param path - 第一个命名参数。
   * @param signal - 取消信号。
   * @returns 路径与端点看到的取消状态。
   */
  @Remote({ parameters: ["path"] })
  async probe(path: string, signal: AbortSignal): Promise<unknown> {
    return { path, aborted: signal.aborted };
  }
}

/** 宿主实现（`registerRemoteGroup` 在 `onInit` 里注册）。 */
@Injectable()
class DemoEndpointDefault extends DemoEndpoint {
  private readonly handlers = inject(RemoteHandlers);

  onInit(): void {
    registerRemoteGroup(this.handlers, this);
  }
}

/** 起一个只有 handler 表的装配。 */
async function boot(): Promise<RemoteHandlers> {
  const app = await bootstrapApplication({
    providers: [RemoteHandlersDefault, DemoEndpointDefault],
    timeoutMs: 5_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return app.get(RemoteHandlers);
}

describe("registerRemoteGroup 的命名参数分派", () => {
  test("多个命名参数：按 `parameters` 的声明顺序逐个传参", async () => {
    const handlers = await boot();
    await expect(
      handlers.invoke("demo/upload", { agent: "s1", request: { data: "AA==" } }),
    ).resolves.toEqual({ agent: "s1", data: "AA==" });
  });

  test("单参数：仍然拿到整个 args（`requestOf` 的剥层语义不变）", async () => {
    const handlers = await boot();
    await expect(handlers.invoke("demo/stat", { path: "/tmp/a" })).resolves.toEqual({
      path: "/tmp/a",
    });
    await expect(handlers.invoke("demo/stat", { request: { path: "/tmp/b" } })).resolves.toEqual({
      path: "/tmp/b",
    });
  });

  test("声明了取消参数的端点：调用方没给信号也拿到一个真信号（永不 abort）", async () => {
    const handlers = await boot();
    // 进程内直调 `invoke` 没有取消方：形参必须是 `AbortSignal`，不能是 `undefined`。
    await expect(handlers.invoke("demo/probe", { path: "/tmp/a" })).resolves.toEqual({
      path: "/tmp/a",
      aborted: false,
    });
  });

  test("调用方给的信号一路传到端点：取消后端点读到 aborted", async () => {
    const handlers = await boot();
    const controller = new AbortController();
    controller.abort(new Error("调用方撤销"));
    await expect(
      handlers.invoke("demo/probe", { path: "/tmp/b" }, controller.signal),
    ).resolves.toEqual({ path: "/tmp/b", aborted: true });
  });
});
