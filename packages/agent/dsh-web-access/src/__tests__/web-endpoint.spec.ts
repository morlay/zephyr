// `web` 组的**宿主面**：`WebEndpointRow` 继承 `endpoint/` 的契约类，把 `web/listProviders` 转发到上游 `Web` 契约。
//
// 判据两条，缺一条就是「装得起来但真机打不通」：
// - **转发**：`listProviders` 落到契约实例上，返回值原样透传；
// - **不再是 404**：`web/listProviders` 在 `RemoteHandlers` 上有 handler。`RemoteGroupsHost` 只认我们自己标了
//   `@RemoteGroup()` 的宿主行，上游 `WebRuntime` 没有这份标记——少了这一行，`remote.web` 那一面照样挂得出来，
//   浏览器一调就是 404（装配期完全看不出来）。
import { bootstrapApplication } from "@morlay/zephyr";
import {
  provideApiGateway,
  provideRemoteGroups,
  provideTypert,
  RemoteHandlers,
} from "@morlay/zephyr-app";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { Web } from "../contract/index.ts";
import { WebEndpointRow } from "../server/web.endpoint.ts";

/** 上游 `Web` 的替身：`listProviders` 回一份可辨认的目录。 */
class WebStub {
  /** 收到的调用次数（判转发有没有真的发生）。 */
  calls = 0;

  /**
   * 可用的搜索 / 抓取后端目录（替身：各一条）。
   * @returns 目录。
   */
  async listProviders(): Promise<{
    search: readonly { id: string; name: string }[];
    fetch: readonly { id: string; name: string }[];
  }> {
    this.calls += 1;
    return { search: [{ id: "ollama", name: "Ollama" }], fetch: [{ id: "http", name: "HTTP" }] };
  }
}

/**
 * 起最小宿主装配：替身契约 + 宿主端点行 + 组装载入口（`RemoteHandlers` 从 `provideApiGateway()` 来）。
 * @returns 装配好的 app 面。
 */
async function boot(): Promise<{ handlers: RemoteHandlers; row: WebEndpointRow; stub: WebStub }> {
  const stub = new WebStub();
  const app = await bootstrapApplication({
    providers: [
      ...provideTypert(),
      ...provideApiGateway(),
      { provide: Web, useValue: stub },
      WebEndpointRow,
      ...provideRemoteGroups(),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return { handlers: app.get(RemoteHandlers), row: app.get(WebEndpointRow), stub };
}

describe("web 的宿主面", { timeout: 30_000 }, () => {
  test("`listProviders` 转发到上游 Web 契约，返回值原样透传", async () => {
    const { row, stub } = await boot();
    expect(await row.listProviders(), "返回值要原样透传（不包 RemoteResult）").toEqual({
      search: [{ id: "ollama", name: "Ollama" }],
      fetch: [{ id: "http", name: "HTTP" }],
    });
    expect(stub.calls, "要真的落到契约上，不是本行自己编的").toBe(1);
  });

  test("wire 上 `web/listProviders` 有 handler：不再是 404，且落到契约上", async () => {
    const { handlers, stub } = await boot();
    const result = await handlers.invoke("web/listProviders", {});
    expect(result, `listProviders 的返回值：${JSON.stringify(result)}`).toEqual({
      search: [{ id: "ollama", name: "Ollama" }],
      fetch: [{ id: "http", name: "HTTP" }],
    });
    expect(stub.calls, "wire 那一次也要真的落到契约上").toBe(1);
  });
});
