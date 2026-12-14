// 跨 bundle 的登记面：dsh 形态里每个 bundle 各自 `bootstrapApplication`、共用宿主 ctx，
// 而 `provideRemoteGroups()` 的服务名固定——后来的那次装配会整行跳过（`hosted()`），
// 所以 `RemoteGroupsHost` 必须在服务面变化后补扫，否则后装 bundle 的端点全部静默 404。
//
// 这两条用例钉的是真形状（两个/三个 app 共用同一个宿主 ctx），不是单 app 的顺风场景。
import { bootstrapApplication, Injectable, type App } from "@morlay/zephyr";
import { remoteMethods } from "@deepseek-ai/dsh-typert-protocol/src/index.ts";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { RemoteHandlers, RemoteMethod as Remote, RemoteGroup } from "@morlay/zephyr-app/contract";
import { RemoteHandlersDefault } from "../remote-handlers.service.ts";
import { provideRemoteGroups } from "../remote-groups.provide.ts";
import { provideTypert } from "../typert.provide.ts";

@RemoteGroup({ name: "earlyProbe" })
class EarlyProbe {
  @Remote()
  async ping(): Promise<unknown> {
    return { ok: "early" };
  }
}

@RemoteGroup({ name: "lateProbe" })
class LateProbe {
  @Remote()
  async ping(): Promise<unknown> {
    return { ok: "late" };
  }
}

@RemoteGroup({ name: "thirdProbe" })
class ThirdProbe {
  @Remote()
  async ping(): Promise<unknown> {
    return { ok: "third" };
  }
}

// 实现类必须**自己**带 `@RemoteGroup`：`remoteGroupHostsOf` 只认自有标记（继承来的不算）。
@RemoteGroup()
@Injectable()
class EarlyProbeDefault extends EarlyProbe {}

@RemoteGroup()
@Injectable()
class LateProbeDefault extends LateProbe {}

@RemoteGroup()
@Injectable()
class ThirdProbeDefault extends ThirdProbe {}

/**
 * 起一个「自己的 bundle」：与 dsh 的行入口同一个形状（`providers` + 宿主 ctx）。
 * @param host - 宿主 app（共用它的 ctx）。
 * @param endpoint - 这个 bundle 自己那一个端点实现。
 * @returns 这次的 app。
 */
async function bundleOf(host: App, endpoint: new () => object): Promise<App> {
  return await bootstrapApplication({
    providers: [RemoteHandlersDefault, ...provideRemoteGroups(), endpoint],
    ctx: host.ctx,
    timeoutMs: 15_000,
  });
}

describe("后装 bundle 的 remote 组也会被登记", () => {
  test("两个 app 共用宿主 ctx：先装的与后装的组都进了 RemoteHandlers", async () => {
    const host = await bootstrapApplication({ providers: [...provideTypert()], timeoutMs: 15_000 });
    onTestFinished(() => host.dispose().catch(() => {}));
    const first = await bundleOf(host, EarlyProbeDefault);
    onTestFinished(() => first.dispose().catch(() => {}));
    const second = await bundleOf(host, LateProbeDefault);
    onTestFinished(() => second.dispose().catch(() => {}));

    // 表由**先装的那个 bundle** 装上（它拥有 `RemoteHandlersDefault` 这一行），服务在共用的宿主 ctx 上。
    const handlers = first.get(RemoteHandlers);
    expect(handlers.has("earlyProbe/ping"), "先装的那个照旧").toBe(true);
    expect(handlers.has("lateProbe/ping"), "后装的那个也要被登记（改前是静的 404）").toBe(true);
    // 认领面（SRC 标记）也一并挂上：上游 `collectSrcClaims` 读的就是它。
    const late = second.get(LateProbeDefault);
    expect(remoteMethods(late)).toEqual([{ method: "ping", invocation: { kind: "direct" } }]);
  });
});

describe("补扫是幂等的", () => {
  test("再来一个 bundle（又一批服务变化）不抛、endpoint 不重复", async () => {
    const host = await bootstrapApplication({ providers: [...provideTypert()], timeoutMs: 15_000 });
    onTestFinished(() => host.dispose().catch(() => {}));
    const first = await bundleOf(host, EarlyProbeDefault);
    onTestFinished(() => first.dispose().catch(() => {}));
    const second = await bundleOf(host, LateProbeDefault);
    onTestFinished(() => second.dispose().catch(() => {}));

    // 第三个 bundle：这一次又会触发 `internal/service` 引起的补扫，前两个实例必须被跳过
    // （`RemoteHandlers.register` 对同一 endpoint 会抛，靠 catch 当"已登记"是不允许的判据）。
    const third = await bundleOf(host, ThirdProbeDefault);
    onTestFinished(() => third.dispose().catch(() => {}));

    const handlers = first.get(RemoteHandlers);
    for (const endpoint of ["earlyProbe/ping", "lateProbe/ping", "thirdProbe/ping"]) {
      expect(handlers.has(endpoint), endpoint + " 在表里恰好一份").toBe(true);
    }
  });
});
