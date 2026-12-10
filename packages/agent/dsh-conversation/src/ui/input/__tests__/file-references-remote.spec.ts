/**
 * 客户端 `remote.fileReferences` 的绑定：`@` 菜单的**文件候选**走这条 namespace。
 *
 * 缺口形状：`ui-reference` 的 `candidates()` 里 `ctx.remote.fileReferences.list(...)`
 * （`vendor/deepseek-harness/packages/client/ui-reference/src/client/index.ts:109`）；descriptor 没 `$mount` 时
 * 这个字段是 `undefined`，真机就是打 `@` 一句
 * `TypeError: Cannot read properties of undefined (reading 'list')`，一条候选都不出
 * （会话候选与文件候选在同一个 `Promise.all` 里，一条抛整批失败）。
 *
 * 本用例只替传输层（`mockTransport`），`RemoteDefault` 与挂载行都是真实现。
 */
import { bootstrapApplication, configure } from "@morlay/zephyr";
import {
  ClientConnectionDefault,
  provideClientConnection,
  provideClientRemote,
  provideClientRemoteGroups,
  mockTransport,
  RemoteClient,
  RemoteDefault,
} from "@morlay/zephyr-app/ui";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { onTestFinished } from "vitest";
import { FileReferencesEndpointClient } from "../file-references.endpoint.client.ts";
import { hasNamespaceMembers, namespaceOf } from "../../remote-namespace.ts";
import { arrayFieldOf, stringFieldOf } from "../../../__tests__/support/wire.ts";

/** `remote.fileReferences` 的调用面（namespace 在契约上是动态面：按运行期形状收窄一次）。 */
interface FileReferencesFace {
  list(
    agent: string,
    query: string,
    signal?: AbortSignal,
  ): Promise<{ ok: boolean; value?: readonly { path?: string }[] }>;
}

describe("客户端 @ 文件候选的 remote 绑定", { timeout: 15_000 }, () => {
  test("装配后 `remote.fileReferences.list` 可用，并按命名参数走 wire", async () => {
    const app = await bootstrapApplication({
      providers: [
        // 传输全替身（`mockTransport`）：连接只做 `RemoteDefault` 的依赖占位，不真连。
        ...provideClientConnection(
          configure(ClientConnectionDefault, { origin: "http://127.0.0.1:1" }),
        ),
        ...provideClientRemote(),
        FileReferencesEndpointClient,
        ...provideClientRemoteGroups(),
      ],
      timeoutMs: 8_000,
    });
    onTestFinished(() => app.dispose().catch(() => {}));
    const remote = app.get(RemoteClient);
    const calls: { endpoint: string; args: unknown }[] = [];
    // `useTransport` 是 `RemoteDefault`（本装配的实现）的成员，契约不列它：按实现类取（同一个令牌同一份实例）。
    app.get(RemoteDefault).useTransport(
      mockTransport({
        "fileReferences/list": (payload) => {
          calls.push({ endpoint: "fileReferences/list", args: payload.args });
          return { ok: true, value: [{ path: "/tmp/a.ts" }] };
        },
      }),
    );
    const face = namespaceOf(remote, "fileReferences");
    expect(
      face,
      "descriptor 没挂上时这里就是 undefined（ui-reference 的 TypeError 来源）",
    ).toBeDefined();
    if (!hasNamespaceMembers<FileReferencesFace>(face, ["list"])) {
      throw new Error("remote.fileReferences 面缺 `list`：$mount 没跑？");
    }
    const result: unknown = await face.list("s1", "hello");
    expect(
      arrayFieldOf(result, "value")?.map((candidate) => stringFieldOf(candidate, "path")),
    ).toEqual(["/tmp/a.ts"]);
    // wire 上的键是 descriptor 的 `wire`（`agentId`）而不是调用方的形参名（`agent`）——
    // 用 `agent` 发出去，服务端 schema 会报 `missing "agentId"; unexpected "agent"`。
    expect(calls).toEqual([
      { endpoint: "fileReferences/list", args: { agentId: "s1", query: "hello" } },
    ]);
  });
});
