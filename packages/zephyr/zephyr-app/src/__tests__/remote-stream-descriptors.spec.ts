// 自编译 descriptor 的**流式面**：`remoteDescriptorsOf` 的产出 → `RemoteDefault.$mount` →
// `remote.<组>.<方法>(…, signal)` 真的开一条流。
//
// 咬住的事故：流式 descriptor 没产出上游的 `cancellation`，业务形参个数又把「去掉 signal 之后是 0 个」
// 凑成了 1 个（`request`）。于是调用方多给的那一个 `AbortSignal` 落进了业务参数位——wire 上多出一个
// `{ request: <AbortSignal> }`（JSON 里变成空对象），宿主拿到一条不该有的请求，取消信号一路都丢。
//
// 判据两条：①descriptor 上 `cancellation` 在、`parameters` 个数等于业务形参个数（可为 0，unary 不受影响）；
// ②挂上我们的 `RemoteDefault` 后 `(signal)` / `(request, signal)` 都能开流、收得到帧，
// `dispose()` 与调用方 abort 之后流收尾。同一份 descriptor 上游 `$mount` 也吃：
// `src/__tests__/remote-descriptor-portability.spec.ts` 的 ⑥。
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  callableOf,
  propertyOf,
  recordOf,
  RemoteClient,
  RemoteGroup,
  RemoteMethod,
  remoteDescriptorsOf,
} from "@morlay/zephyr-app/contract";
import {
  ClientConnectionDefault,
  provideClientConnection,
  provideClientRemote,
} from "@morlay/zephyr-app/ui";
import { MockHost, MockHostTransport, type MockStreams } from "../testing/mock-host.ts";

/** 一帧（流里的最小形状）。 */
interface Frame {
  readonly seq: number;
}

/**
 * 两端共用的组契约：没有业务参数的流式方法、带业务参数的流式方法，外加一个 unary 作对照
 * （unary 没有「末尾是取消信号」这条约定，形状不许跟着变）。
 */
@RemoteGroup({ name: "specStream" })
class SpecStreamEndpoint {
  @RemoteMethod({ mode: "stream" })
  control(_signal?: AbortSignal): AsyncIterable<Frame> {
    throw new Error("契约类未实现");
  }

  @RemoteMethod({ mode: "stream" })
  follow(_request: { readonly id: string }, _signal?: AbortSignal): AsyncIterable<Frame> {
    throw new Error("契约类未实现");
  }

  @RemoteMethod()
  async ping(): Promise<string> {
    throw new Error("契约类未实现");
  }
}

/**
 * 取动态面上的一格并当方法调（`remote.<组>` 的运行期成员没有静态类型）。
 * @param face - 那个面。
 * @param name - 方法名。
 * @returns 调用口。
 * @throws 面上没有这个名字的方法。
 */
function methodOf(face: unknown, name: string): (...args: readonly unknown[]) => unknown {
  const method = callableOf(face, name);
  if (method === undefined) throw new Error(`[spec] 面上没有 ${name}`);
  return method;
}

/**
 * 取一个流面返回值上的两格（流式方法返回的是运行期拼出来的对象，没有静态类型）。
 * @param handle - 方法的返回值。
 * @returns `next`（取下一帧）与 `dispose`（收尾这条流）。
 * @throws 返回值不是流面。
 */
function streamOf(handle: unknown): { next(): Promise<unknown>; dispose(): unknown } {
  const iterate = callableOf(handle, Symbol.asyncIterator);
  const dispose = callableOf(handle, "dispose");
  if (iterate === undefined || dispose === undefined)
    throw new TypeError("[spec] 流面缺少 Symbol.asyncIterator 或 dispose");
  const next = callableOf(iterate(), "next");
  if (next === undefined) throw new TypeError("[spec] 流迭代面没有 next");
  return { next: async (): Promise<unknown> => await next(), dispose: (): unknown => dispose() };
}

/**
 * 一条**不自己结束**的流：先出帧，然后等 `signal` 收尾（`dispose()` / 调用方 abort 才结束）。
 * @param frames - 先出的帧。
 * @param signal - 取消信号（`mockTransport` 把调用方给的那一个传进来）。
 * @returns 帧流。
 */
async function* framesUntilAborted(
  frames: readonly Frame[],
  signal: AbortSignal,
): AsyncGenerator<Frame> {
  for (const frame of frames) yield frame;
  await new Promise<void>((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener("abort", () => resolve(), { once: true });
  });
}

/** `mockTransport` 的流表里记下的每一次 `openStream`（端点 + wire 载荷）。 */
interface OpenedStream {
  readonly endpoint: string;
  readonly payload: unknown;
}

describe("`remoteDescriptorsOf` 的流式面", { timeout: 15_000 }, () => {
  test("① 流式方法带 `cancellation`，业务参数个数是去掉末尾 signal 之后的实际个数（可以 0）", () => {
    const { descriptors } = remoteDescriptorsOf(SpecStreamEndpoint);
    const byMethod = new Map(descriptors.map((descriptor) => [descriptor.method, descriptor]));

    const control = byMethod.get("control");
    expect(
      control?.cancellation,
      "流式方法要把「末尾是取消信号」说在 descriptor 上：调用方多给的那个 AbortSignal 靠它才认得出",
    ).toEqual({ parameter: "signal" });
    expect(
      control?.parameters.length,
      "没有业务参数的流式方法在 wire 上就是 0 个参数（不许凑一个假的 `request`）",
    ).toBe(0);

    const follow = byMethod.get("follow");
    expect(follow?.cancellation, "带业务参数的流式方法同样：取消信号不进 wire").toEqual({
      parameter: "signal",
    });
    expect(
      follow?.parameters.map((parameter) => parameter.wire),
      "只声明业务参数：`(request, signal)` 的 wire 参数是 1 个",
    ).toEqual(["request"]);

    const ping = byMethod.get("ping");
    expect(ping?.cancellation, "unary 没有这条约定").toBeUndefined();
    expect(ping?.parameters.length, "unary 保持现状：至少一个 `request`").toBe(1);
  });

  test("② 挂上我们的 `RemoteDefault`：`(signal)` 与 `(request, signal)` 都开流、收帧，`dispose()` / abort 后收尾", async () => {
    const opened: OpenedStream[] = [];
    const streams: MockStreams = {
      "specStream/control": (payload, signal) => {
        opened.push({ endpoint: "specStream/control", payload });
        return framesUntilAborted([{ seq: 1 }, { seq: 2 }], signal);
      },
      "specStream/follow": (payload, signal) => {
        opened.push({ endpoint: "specStream/follow", payload });
        return framesUntilAborted([{ seq: 3 }], signal);
      },
    };
    const app = await bootstrapApplication({
      providers: [
        ...provideClientConnection(
          configure(ClientConnectionDefault, { origin: "http://127.0.0.1:1" }),
        ),
        ...provideClientRemote(),
        { provide: MockHost, useValue: new MockHost({}, streams) },
        MockHostTransport,
      ],
      timeoutMs: 15_000,
    });
    try {
      const remote = app.get(RemoteClient);
      await remote.$mount(remoteDescriptorsOf(SpecStreamEndpoint));
      const face = recordOf(propertyOf(remote, "specStream"), "remote.specStream");

      // 没有业务参数的流式方法：唯一一个实参就是取消信号。
      const control = streamOf(methodOf(face, "control")(new AbortController().signal));
      await expect(
        control.next(),
        "第一帧要按帧到（旧形状下这个位置是 `{ request: <AbortSignal> }`，宿主收到一条不该有的请求）",
      ).resolves.toMatchObject({ done: false, value: { seq: 1 } });
      await expect(control.next()).resolves.toMatchObject({ done: false, value: { seq: 2 } });
      control.dispose();
      await expect(control.next(), "`dispose()` 之后这条流收尾").resolves.toMatchObject({
        done: true,
      });

      // 带业务参数的流式方法：`(request, signal)`。
      const caller = new AbortController();
      const follow = streamOf(methodOf(face, "follow")({ id: "s1" }, caller.signal));
      await expect(follow.next()).resolves.toMatchObject({ done: false, value: { seq: 3 } });
      caller.abort();
      await expect(follow.next(), "调用方 abort 之后这条流收尾").resolves.toMatchObject({
        done: true,
      });

      expect(opened, "wire 上只有业务参数：调用方给的 AbortSignal 不进 args").toEqual([
        { endpoint: "specStream/control", payload: { args: {} } },
        { endpoint: "specStream/follow", payload: { args: { request: { id: "s1" } } } },
      ]);
    } finally {
      await app.dispose();
    }
  });
});
