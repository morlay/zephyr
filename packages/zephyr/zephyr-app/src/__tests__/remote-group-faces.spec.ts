// 组面就位的读口（`RemoteGroupFaces`）：装载行在组 `$mount` 之后登记，消费方只声明要哪一组。
//
// 判据两条：
// - 就位后读取立即可用（`faceOf` / `requireNow` / `require` 都拿到同一面）；
// - 未就位（组没装 / 面缺方法）是同一错误面（`RemoteGroupNotReadyError`，带组名）。
// 另守 `when` 的等待：惰性 descriptor 的挂载轮次在飞时，`require` 等它完成再兑现（不是 50 轮轮询）。
import {
  bootstrapApplication,
  configure,
  inject,
  Injectable,
  type ProviderEntry,
} from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import {
  ClientConnectionDefault,
  provideClientConnection,
  provideClientRemote,
} from "@morlay/zephyr-app/ui";
import {
  groupFaceOf,
  hasGroupMembers,
  RemoteGroupFaces,
  RemoteGroupNotReadyError,
  requireGroupFace,
} from "../ui/remote-group-faces.ts";
import { provideClientRemoteGroups } from "../ui/remote-groups.client.ts";
import { provideRemoteGroups } from "../remote-groups.provide.ts";
import { RemoteHandlersDefault } from "../remote-handlers.service.ts";
import {
  remoteDescriptorsOf,
  RemoteClient,
  RemoteGroup,
  RemoteMethod,
} from "@morlay/zephyr-app/contract";

/** 就位的组：契约 + 宿主实现行（宿主行在客户端装配里也被装载行挂上面）。 */
@RemoteGroup({ name: "probe" })
class ProbeEndpoint {
  /**
   * 一个无参方法。
   * @returns 固定回话。
   */
  @RemoteMethod()
  async rows(): Promise<{ readonly ok: boolean }> {
    throw new Error("契约类未实现");
  }
}

/** `probe` 的宿主行。 */
@RemoteGroup()
class ProbeEndpointDefault extends ProbeEndpoint {
  override async rows(): Promise<{ readonly ok: boolean }> {
    return { ok: true };
  }
}

/** 只声明、不装实现的组：用来判「组未就位」。 */
@RemoteGroup({ name: "absentProbe" })
class AbsentProbeEndpoint {
  /**
   * 一个无参方法（本组不装实现）。
   * @returns 固定回话。
   */
  @RemoteMethod()
  async ping(): Promise<void> {
    throw new Error("契约类未实现");
  }
}

/** 惰性 descriptor 的组：`loadTypertRemote` 延迟一个宏任务，挂载轮次会跨过消费者的 `onInit`。 */
@RemoteGroup({ name: "slowProbe" })
class SlowProbeEndpoint {
  /**
   * 一个无参方法。
   * @returns 固定回话。
   */
  @RemoteMethod()
  async ping(): Promise<string> {
    throw new Error("契约类未实现");
  }
}

/** `slowProbe` 的宿主行：惰性通道延迟一个宏任务。 */
@RemoteGroup({
  loadTypertRemote: async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    return remoteDescriptorsOf(SlowProbeEndpoint);
  },
})
class SlowProbeEndpointDefault extends SlowProbeEndpoint {
  override async ping(): Promise<string> {
    return "pong";
  }
}

/** 消费者行：`onInit` 里 `require` 要这一组（清单排在形态行之后）。 */
@Injectable()
class SlowWaiter {
  private readonly faces = inject(RemoteGroupFaces);

  seen: Record<string, unknown> | undefined;

  async onInit(): Promise<void> {
    this.seen = await this.faces.require(SlowProbeEndpoint);
  }
}

/** 消费者行：同步要一组的行（组没装 → 装配期统一错误面）。 */
@Injectable()
class AbsentWaiter {
  private readonly faces = inject(RemoteGroupFaces);

  onInit(): void {
    this.faces.requireNow(AbsentProbeEndpoint);
  }
}

/** 客户端半（`Remote` 与它的传输）+ 宿主执行面（`$mount` 之后 `remote.<组>` 才可读）。 */
const HALVES: ProviderEntry[] = [
  ...provideClientConnection(configure(ClientConnectionDefault, { origin: "http://127.0.0.1:1" })),
  ...provideClientRemote(),
  RemoteHandlersDefault,
  ...provideRemoteGroups(),
];

async function boot(
  rows: readonly ProviderEntry[],
): Promise<ReturnType<typeof bootstrapApplication>> {
  const app = await bootstrapApplication({
    providers: [...HALVES, ProbeEndpointDefault, ...provideClientRemoteGroups(), ...rows],
    timeoutMs: 15_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return app;
}

/** 从 promise 里取出拒绝值（判错误面用，不让断言把类型藏起来）。 */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return await promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe("组面就位的读口（RemoteGroupFaces）", { timeout: 15_000 }, () => {
  test("就位后读取立即可用：faceOf / requireNow / require 拿到同一面", async () => {
    const app = await boot([]);
    const faces = app.get(RemoteGroupFaces);
    const remote = app.get(RemoteClient);

    const face = faces.faceOf(ProbeEndpoint);
    expect(hasGroupMembers<{ rows(): Promise<unknown> }>(face, ["rows"])).toBe(true);
    expect(faces.requireNow(ProbeEndpoint), "同步读与 faceOf 是同一面").toBe(face);
    const required = await faces.require(ProbeEndpoint, (value) =>
      hasGroupMembers<{ rows(): Promise<unknown> }>(value, ["rows"]) ? value : undefined,
    );
    expect(required).toBe(face);
    expect(groupFaceOf(remote, ProbeEndpoint), "纯函数读口（给形态类）同一面").toBe(face);
    expect(requireGroupFace(remote, ProbeEndpoint)).toBe(face);
  });

  test("组未就位：faceOf 是 undefined，requireNow / require / 纯函数抛同一错误面", async () => {
    const app = await boot([]);
    const faces = app.get(RemoteGroupFaces);
    const remote = app.get(RemoteClient);

    expect(faces.faceOf(AbsentProbeEndpoint)).toBeUndefined();
    const syncError: unknown = (() => {
      try {
        faces.requireNow(AbsentProbeEndpoint);
        return undefined;
      } catch (error: unknown) {
        return error;
      }
    })();
    if (!(syncError instanceof RemoteGroupNotReadyError)) {
      throw new Error(`requireNow 必须抛 RemoteGroupNotReadyError，实际：${String(syncError)}`);
    }
    expect(syncError.group).toBe("absentProbe");
    expect(String(syncError)).toMatch(/remote\.absentProbe/u);

    const asyncError = await rejectionOf(faces.require(AbsentProbeEndpoint));
    if (!(asyncError instanceof RemoteGroupNotReadyError)) {
      throw new Error(`require 必须抛 RemoteGroupNotReadyError，实际：${String(asyncError)}`);
    }
    expect(asyncError.group).toBe("absentProbe");

    const remoteError: unknown = (() => {
      try {
        requireGroupFace(remote, AbsentProbeEndpoint);
        return undefined;
      } catch (error: unknown) {
        return error;
      }
    })();
    expect(remoteError, "形态类走的纯函数也是同一错误面").toBeInstanceOf(RemoteGroupNotReadyError);
    expect(groupFaceOf(remote, AbsentProbeEndpoint)).toBeUndefined();
  });

  test("面缺本行要用的方法：同样是 RemoteGroupNotReadyError（带组名）", async () => {
    const app = await boot([]);
    const faces = app.get(RemoteGroupFaces);
    const remote = app.get(RemoteClient);

    const syncError: unknown = (() => {
      try {
        faces.requireNow(ProbeEndpoint, () => undefined);
        return undefined;
      } catch (error: unknown) {
        return error;
      }
    })();
    expect(syncError).toBeInstanceOf(RemoteGroupNotReadyError);
    expect(String(syncError)).toMatch(/remote\.probe/u);
    const requireError = await rejectionOf(faces.require(ProbeEndpoint, () => undefined));
    expect(requireError, "require 等就位后复用 requireNow：窄化失败也是同一错误面").toBeInstanceOf(
      RemoteGroupNotReadyError,
    );
    const remoteError = await rejectionOf(
      Promise.resolve().then(() => requireGroupFace(remote, ProbeEndpoint, () => undefined)),
    );
    expect(remoteError).toBeInstanceOf(RemoteGroupNotReadyError);
  });

  test("when 等到挂载轮次完成：惰性 descriptor 在飞时消费者 require 不误判缺", async () => {
    // `slowProbe` 的 `loadTypertRemote` 延迟一个宏任务：消费者的 `onInit` 早于那一轮挂载完成。
    const app = await boot([SlowProbeEndpointDefault, SlowWaiter]);
    const waiter = app.get(SlowWaiter);
    expect(
      hasGroupMembers<{ ping(): Promise<unknown> }>(waiter.seen, ["ping"]),
      "require 必须等挂载轮次完成再兑现",
    ).toBe(true);
  });

  test("消费者行 requireNow 未就位：装配期就是同一错误面（RemoteGroupNotReadyError）", async () => {
    const failure: unknown = await bootstrapApplication({
      providers: [...HALVES, ProbeEndpointDefault, ...provideClientRemoteGroups(), AbsentWaiter],
      timeoutMs: 15_000,
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(RemoteGroupNotReadyError);
    expect(String(failure)).toMatch(/remote\.absentProbe/u);
  });
});
