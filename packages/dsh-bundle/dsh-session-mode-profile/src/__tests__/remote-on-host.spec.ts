// 判据（两条，都是这一层的接线事实）：
//
// ① **我们的组不走宿主的上游 `remote`**：客户端形态按契约挂到 `remote.<组>` 上（只发布 descriptor），
//    转发照样走 `transport`。session-mode 的 wire 面已经改成 REST（`/api/session-mode/v1`），不再有 remote 组，
//    所以这条通用判据由本文件自造的一组夹具钉住——别让「宿主提供 remote 时组照样能挂能调」失去覆盖。
// ② **REST 面在宿主装配里可达**：`providers()` 装了 api-group 的载体（`provideApiGroups()`：端点行在
//    自己的 `onInit` 里 `ApiRouter.attach`，没有载体装配期就报「没有提供者」）与 session-mode 端点行。
import { bootstrapApplication, type ProviderEntry } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  RemoteGroup,
  RemoteMethod,
  propertyOf,
  remoteClientOf,
  remoteDescriptorsOf,
} from "@morlay/zephyr-app/contract";
import { provideClientRemoteGroups, RemoteTransport } from "@morlay/zephyr-app/ui";
import { mountUpstreamRemote, provideApiGroups } from "@morlay/zephyr-app/testing";
import { provideSessionMode } from "@morlay/session-mode";
import { SessionModeEndpointDefault } from "@morlay/session-mode/server";
import { bootstrapContextOf, providers } from "../dsh-bundle.ts";

/** 一条 wire 调用的记录。 */
interface WireCall {
  readonly endpoint: string;
  readonly payload: unknown;
}

// —— 夹具组（本文件自造）：一个只有 `probe/roster` 的小组，客户端形态从它继承 ——

@RemoteGroup({ name: "probe", loadTypertRemote: async () => remoteDescriptorsOf(ProbeEndpoint) })
class ProbeEndpoint {
  @RemoteMethod()
  async roster(): Promise<unknown> {
    throw new Error("probe/roster：夹具契约，不该被直接调");
  }
}

/** `probe` 组的客户端形态（挂载归装载行）。 */
class ProbeEndpointClient extends remoteClientOf(ProbeEndpoint) {}

/**
 * 客户端的装配行：夹具那一组 + 一条只记录调用的传输。
 *
 * 传输由**我们**提供（两套装配里都是），所以这里给它一个替身；`Remote` 由宿主给，我们不用它。
 * @param calls - 抓到调用的落点。
 * @returns 清单。
 */
function rowsOf(calls: WireCall[]): readonly ProviderEntry[] {
  return [
    // 组的挂载归装载行（`remote` 由宿主的上游实现提供，令牌由装配末尾的 `adoptNamedServices` 补）。
    ...provideClientRemoteGroups(),
    ProbeEndpointClient,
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

/**
 * 一条清单条目上的实现类（类条目本身就是它；值 / 工厂条目在 `provide` 上）。
 * @param entry - 清单里的一条。
 * @returns 实现类，没有则 `undefined`。
 */
function implOf(entry: ProviderEntry): Function | undefined {
  if (typeof entry === "function") return entry;
  const provide = propertyOf(entry, "provide");
  return typeof provide === "function" ? provide : undefined;
}

describe("我们的组与宿主的上游 remote", () => {
  test("① 按契约组名挂上去，且不占上游保留名", async () => {
    const upstream = await mountUpstreamRemote({ mode: "default", modes: [] });
    const client = await bootstrapApplication({
      providers: rowsOf([]),
      ctx: bootstrapContextOf(upstream.ctx),
    });
    try {
      // 组名从契约继承，所以 `remote.probe` 必须**在**（按名字读的消费方靠它解析），
      // 而不撞上游保留名（`RemoteNamespaceService` 原型链上的 `remove`）。
      const face: unknown = upstream.ctx.get("remote.probe");
      expect(
        face,
        "装配之后 `remote.probe` 必须在（挂载是客户端行自己的职责）",
      ).toBeDefined();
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
      const result = await client.get(ProbeEndpointClient).roster();
      // 转发返回的是**宿主给的裸值**（调用方把它直接当契约的返回值用，没有 `unwrap`）。
      expect(result).toEqual({ mode: "default", modes: [] });
      // 无参方法：wire 载荷是 `{ args: {} }`（与上游 `{ args }` 同形）。
      expect(calls).toEqual([{ endpoint: "probe/roster", payload: { args: {} } }]);
    } finally {
      await client.dispose();
      await upstream.dispose();
    }
  });
});

describe("session-mode 的 REST 面在宿主装配里", () => {
  test("providers() 装了 api-group 的载体与端点行（REST 路由的接线两件齐）", () => {
    const rows = providers();
    const carriers = provideApiGroups();
    expect(carriers, "provideApiGroups() 应当恰好一行载体").toHaveLength(1);
    const carrierEntry = carriers[0];
    if (carrierEntry === undefined) throw new Error("provideApiGroups() 没有给出载体行");
    const carrier = implOf(carrierEntry);
    if (carrier === undefined) throw new Error("载体行上没有实现类");
    expect(
      rows.some((entry) => implOf(entry) === carrier),
      "宿主清单少了 api-group 的载体：端点行的 `ApiRouter.attach` 没有挂载目标",
    ).toBe(true);
    const endpoints = provideSessionMode().filter(
      (entry) => implOf(entry) === SessionModeEndpointDefault,
    );
    expect(endpoints, "provideSessionMode() 里的端点行").toHaveLength(1);
    expect(
      rows.some((entry) => implOf(entry) === SessionModeEndpointDefault),
      "宿主清单少了 session-mode 的 REST 端点行",
    ).toBe(true);
  });
});
