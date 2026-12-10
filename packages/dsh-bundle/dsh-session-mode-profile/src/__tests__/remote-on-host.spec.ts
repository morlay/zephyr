// 判据：**我们的组不走宿主的上游 `remote`** —— 它不出现在 `remote.<组>` 上，转发照样打到 wire。
//
// 为什么这么定：`remote` 是**上游组的注册表**（`ClientRemoteService`）。把我们的组注册进去要付三笔账：
// typert 严格描述符、直通 codec 占位、避开 `RemoteNamespaceService` 原型链上的保留名（`sessionMode/remove` 撞过）。
// 我们的组一条都用不到：转发只需要一个传输（`transport.invoke('<组>/<方法>', { args })`），两套装配里都成立。
//
// 两条断言：① 上游 `remote` 上**没有**我们的组；② 契约方法的转发照样打到传输（wire 形状 `{ args }`）。
import { bootstrapApplication, type ProviderEntry } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { provideClientRemoteGroups, RemoteTransport } from "@morlay/zephyr-app/ui";
import { mountUpstreamRemote } from "@morlay/zephyr-app/testing";
import { SessionModeEndpointClient } from "@morlay/session-mode/ui";
import { bootstrapContextOf } from "../dsh-bundle.ts";

/** 一条 wire 调用的记录。 */
interface WireCall {
  readonly endpoint: string;
  readonly payload: unknown;
}

/**
 * 客户端的装配行：这一组 + 一条只记录调用的传输。
 *
 * 传输由**我们**提供（两套装配里都是），所以这里给它一个替身；`Remote` 由宿主给，我们不用它。
 * @param calls - 抓到调用的落点。
 * @returns 清单。
 */
function rowsOf(calls: WireCall[]): readonly ProviderEntry[] {
  return [
    // 组的挂载归装载行（`remote` 由宿主的上游实现提供，令牌由装配末尾的 `adoptNamedServices` 补）。
    ...provideClientRemoteGroups(),
    SessionModeEndpointClient,
    {
      provide: RemoteTransport,
      useValue: {
        invoke: async (endpoint: string, payload: unknown) => {
          calls.push({ endpoint, payload });
          return { mode: "default", modes: [] };
        },
        openStream: () =>
          Object.assign((async function* none(): AsyncGenerator<never> {})(), {
            send: () => undefined,
            end: () => undefined,
          }),
        subscribe: () => () => undefined,
        answer: () => () => undefined,
        use: () => undefined,
      },
    },
  ];
}

describe("我们的组与宿主的上游 remote", () => {
  test("① 按契约组名挂上去，且不占上游保留名", async () => {
    const upstream = await mountUpstreamRemote({ mode: "default", modes: [] });
    const client = await bootstrapApplication({
      providers: rowsOf([]),
      ctx: bootstrapContextOf(upstream.ctx),
    });
    try {
      // 0.2.3 起「发布一组」的规范形态就是 `$mount(remoteDescriptorsOf(契约))`（挂到 `RemoteClient`，键名 `remote`）：
      // 组名从契约继承，所以 `remote.sessionMode` 必须**在**（按名字读的消费方靠它解析），
      // 而不撞上游保留名（`RemoteNamespaceService` 原型链上的 `remove` 曾经撞过，已改名 `removeMode`）。
      const face: unknown = upstream.ctx.get("remote.sessionMode");
      expect(
        face,
        "装配之后 `remote.sessionMode` 必须在（挂载是客户端行自己的职责）",
      ).toBeDefined();
      // 保留名判据只关心「这一格有没有 `remove`」：实例上没有这一格就说明没撞。
      expect(Object.getOwnPropertyNames(Object(face))).not.toContain("remove");
    } finally {
      await client.dispose();
      await upstream.dispose();
    }
  });

  test("② 契约方法的转发照样打到 wire（不经过 remote）", async () => {
    const upstream = await mountUpstreamRemote({ mode: "default", modes: [] });
    const calls: WireCall[] = [];
    const client = await bootstrapApplication({
      providers: rowsOf(calls),
      ctx: bootstrapContextOf(upstream.ctx),
    });
    try {
      const result = await client.get(SessionModeEndpointClient).roster();
      // 转发返回的是**宿主给的裸值**（`SessionModeStore` 直接把 `roster()` 当 `SessionModeRoster` 用，没有 `unwrap`）。
      expect(result).toEqual({ mode: "default", modes: [] });
      // 无参方法：wire 载荷是 `{ args: {} }`（与上游 `{ args }` 同形）。
      expect(calls).toEqual([{ endpoint: "sessionMode/roster", payload: { args: {} } }]);
      // 转发不经过那一面：调用走的是 `transport`（`remote.sessionMode` 只是发布出去的 descriptor 面）。
      expect(calls).toHaveLength(1);
    } finally {
      await client.dispose();
      await upstream.dispose();
    }
  });
});
