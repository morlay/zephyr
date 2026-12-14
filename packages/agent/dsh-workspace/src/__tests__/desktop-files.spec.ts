// `remote.desktopFiles` 的**宿主面**：`DesktopFilesEndpointRow` 继承 `endpoint/` 的契约类，把三个 wire 方法
// 转发到上游 `DesktopFiles` 契约。
//
// 判据两条，缺一条就是「装得起来但真机打不通」：
// - **转发**：三个方法落到契约实例上，返回值原样透传（`signal` 一定是真的 `AbortSignal`：上游
//   `open` 的错误分支第一句就是读 `signal.aborted`）；
// - **不再 404**：`desktopFiles/open` / `applications` / `canOpen` 在 `RemoteHandlers` 上有 handler。
//   `RemoteGroupsHost` 只认我们自己标了 `@RemoteGroup()` 的宿主行，上游没有这份标记——少了这一行，
//   `remote.desktopFiles` 那一面照样挂得出来，浏览器一调就是 404（装配期完全看不出来）。
//
// 上游 `DesktopFiles` 的路径校验、原生握手与错误码都在上游包里（`api/workspace-files/src/desktop-files.ts`），
// 这里用替身只判「接线对不对」：真握手要宿主机与原生命令，不是单测能钉的。
// 替身**不 extends 契约**：契约的签名引上游类型（`DesktopFileOpenRequest` 这类），而测试文件里 import
// `@deepseek-ai/dsh-*` 会被「测试文件要 devDependencies」判红（本包的它们是 peerDependencies）。
import { bootstrapApplication } from "@morlay/zephyr";
import {
  provideApiGateway,
  provideRemoteGroups,
  provideTypert,
  RemoteHandlers,
} from "@morlay/zephyr-app";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { DesktopFiles } from "../contract/index.ts";
import { DesktopFilesEndpointRow } from "../server/desktop-files.endpoint.ts";
import { at } from "./support/wire.ts";

/** 上游 `DesktopFiles` 的替身：记下每次调用，回可辨认的值。 */
class DesktopFilesStub {
  /** 收到的调用（`request` / `signal` 原样记，用来判接线有没有丢东西）。 */
  readonly calls: { method: string; request?: unknown; signal?: unknown }[] = [];

  /**
   * 这个部署能不能打开原生桌面。
   * @returns 恒 `true`（替身）。
   */
  canOpen(): boolean {
    this.calls.push({ method: "canOpen" });
    return true;
  }

  /**
   * 服务端桌面描述（wire 面不用它，契约要求实现）。
   * @returns 固定的一份描述。
   */
  hostDesktop(): {
    name: string;
    available: boolean;
    fileManager: "finder" | "explorer" | "directory" | null;
  } {
    return { name: "stub-host", available: true, fileManager: "finder" };
  }

  /**
   * 打开 / 显示一个路径。
   * @param request - 路径与动作。
   * @param signal - 调用方生命周期。
   * @returns 打开器的确认。
   */
  async open(request: unknown, signal: AbortSignal): Promise<{ opened: true }> {
    this.calls.push({ method: "open", request, signal });
    return { opened: true };
  }

  /**
   * 查路径的关联应用。
   * @param request - 路径。
   * @param signal - 调用方生命周期。
   * @returns 一份应用清单（固定一条，用来判返回值有没有被吞）。
   */
  async applications(request: unknown, signal: AbortSignal): Promise<readonly { name: string }[]> {
    this.calls.push({ method: "applications", request, signal });
    return [{ name: "Preview" }];
  }
}

/**
 * 起最小宿主装配：替身契约 + 宿主端点行 + 组装载入口（`RemoteHandlers` 从 `provideApiGateway()` 来）。
 * @param withFiles - 交不交 `DesktopFiles` 契约面；`false` 是「上游那一行没装 / 排在本行之后」的形态。
 * @returns 装配好的 app 面。
 */
async function boot(withFiles = true): Promise<{
  handlers: RemoteHandlers;
  row: DesktopFilesEndpointRow;
  stub: DesktopFilesStub;
}> {
  const stub = new DesktopFilesStub();
  const app = await bootstrapApplication({
    providers: [
      ...provideTypert(),
      ...provideApiGateway(),
      ...(withFiles ? [{ provide: DesktopFiles, useValue: stub }] : []),
      DesktopFilesEndpointRow,
      ...provideRemoteGroups(),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return {
    handlers: app.get(RemoteHandlers),
    row: app.get(DesktopFilesEndpointRow),
    stub,
  };
}

describe("desktopFiles 的宿主面", { timeout: 30_000 }, () => {
  test("三个方法都转发到上游 DesktopFiles 契约，signal 是真的 AbortSignal", async () => {
    const { row, stub } = await boot();
    // 直接调（不经 wire）：进程内没有取消方时本行自己铸一个信号，上游那份 `signal.aborted` 才不会炸。
    expect(await row.canOpen(), "canOpen 的返回值要原样透传").toBe(true);
    expect(
      await row.open({ path: "/tmp/a.txt", action: "reveal" }),
      "open 的返回值要原样透传",
    ).toEqual({
      opened: true,
    });
    expect(
      await row.applications({ path: "/tmp/a.txt" }),
      "applications 的返回值要原样透传",
    ).toEqual([{ name: "Preview" }]);
    expect(stub.calls.map((call) => call.method)).toEqual(["canOpen", "open", "applications"]);
    for (const call of stub.calls) {
      if (call.method === "canOpen") continue;
      expect(call.signal, `${call.method} 拿到的 signal 必须是真的 AbortSignal`).toBeInstanceOf(
        AbortSignal,
      );
      expect(at(call.request, "path"), `${call.method} 的 request 要原样过去`).toBe("/tmp/a.txt");
    }
  });

  test("wire 上三个端点都有 handler：不再是 404，且落到契约上", async () => {
    const { handlers, stub } = await boot();
    // 键名是契约上的 `@RemoteMethod({ parameters })`：`open` / `applications` 取 `request`，`canOpen` 无参。
    expect(await handlers.invoke("desktopFiles/canOpen", {}), "canOpen 没有 handler 就是 404").toBe(
      true,
    );
    const opened = await handlers.invoke("desktopFiles/open", {
      request: { path: "/tmp/b.txt", action: "reveal" },
    });
    expect(at(opened, "opened"), `open 的返回值：${JSON.stringify(opened)}`).toBe(true);
    const applications = await handlers.invoke("desktopFiles/applications", {
      request: { path: "/tmp/b.txt" },
    });
    expect(applications, "applications 的返回值要原样回去").toEqual([{ name: "Preview" }]);
    // 三次都真落到了契约上（不是被 handler 表兜成空值）。
    expect(stub.calls.map((call) => call.method)).toEqual(["canOpen", "open", "applications"]);
    const wireSignals = stub.calls.slice(1).map((call) => call.signal);
    expect(
      wireSignals.every((signal) => signal instanceof AbortSignal),
      "wire 上 `(request, signal)` 的最后一个形参要拿到真的信号",
    ).toBe(true);
    expect(at(stub.calls[1]?.request, "path"), "wire 的 request 要原样过去").toBe("/tmp/b.txt");
  });

  // 注入是 `inject.optional`（`desktopFiles` 没有自己的行，由上游 `WorkspaceFiles` 构造里发布）：
  // 「没发布」这一档必须装配期就报出来，而不是等第一次请求变成 `Cannot read properties of undefined`。
  test("上游 desktopFiles 服务没发布：装配期就报出该由谁提供", async () => {
    await expect(boot(false)).rejects.toThrow(/desktopFiles：上游 DesktopFiles 服务没有发布/);
  });
});
