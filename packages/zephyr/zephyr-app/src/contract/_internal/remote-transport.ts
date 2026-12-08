// 传输契约：**所有组的请求都从这里出去**（我们自己的组与上游组同一条传输）。
//
// 分工（两者别混）：
// - `Remote`：**上游组**的注册表适配层（`$mount` / `remote.<ns>` / `whenNamespace`）；
// - `RemoteTransport`：传输本身（`invoke` / `openStream` / 推送订阅），两套装配里都由我们提供。
//
// 为什么转发层注入这个而不是 `Remote`：`Remote` 在 B（dsh 宿主）里是上游那份实现，
// 它没有我们的 `invoke`；而传输是我们自己的，两套形态下语义一致。
import { Injectable } from "@morlay/zephyr";
// 契约归属：本仓自造 —— 上游没有这个服务面（是另立的能力，不是投影）；出处见 ./index.ts 的对应那一条。

// 传输的**wire 面**（`RemoteTransportFace` / 它的三种载荷）与令牌在同一个文件里：
//
// 它们原本住 `src/client/remote/remote-transport.ts`（实现与形状同一个文件）。搬进契约面之后，
// 契约面只许引契约面，所以形状跟着令牌一起进来；实现侧（`remote-transport.ts` 的 `muxTransport`）
// 反过来从 `@morlay/zephyr-app/contract` 取这几个类型，方向是 `client → contract`。
//
// **为什么不能留在实现文件里**：`RemoteTransport`（令牌）的每个方法签名都要它们——令牌在契约面，
// 形状在实现面，就是「契约引实现」那条反边（`cross-face-direction` 判的正是它）。

/** 一次 remote 调用。 */
export interface RemoteTransportFace {
  /**
   * 调用一个 remote 方法。
   * @param endpoint - `<namespace>/<method>`。
   * @param payload - wire 载荷（上游要求 `{ args: <plain object> }`）。
   * @returns 宿主的返回值。
   */
  invoke(endpoint: string, payload: object, signal?: AbortSignal): Promise<unknown>;

  /**
   * 打开一个**流式** remote 方法（`workspace/follow` 这类，宿主逐帧回 `item`）。
   * @param endpoint - `<namespace>/<method>`。
   * @param payload - wire 载荷（`{ args: <plain object> }`）。
   * @param signal - 取消信号：abort 时向宿主发 `cancel` 并结束迭代。
   * @returns 宿主逐帧产出的值。
   */
  openStream(endpoint: string, payload: object, signal: AbortSignal): RemoteStreamFace;

  /**
   * 订阅宿主的推送（events 流，读到 `api-session/*` 那类帧时回调）。
   * @param deliver - 收到一帧时调用它（`channel` + 载荷）。
   * @returns 退订函数。
   */
  subscribe?(deliver: (channel: string, ...args: unknown[]) => void): () => void;

  /**
   * 注册**要答复**的转发事件（上游 `waterfall` 帧：审批、用户提问）。
   *
   * 与 {@link RemoteTransportFace.subscribe} 的区别是返回值：这里每个请求都要给一个结果，
   * 传输层负责把它送回宿主（上游 wire 是 unary 端点 `$events/result`）。
   * @param handle - 收到一条请求时调用它，返回本次的结论。
   * @returns 退订函数。
   */
  answer?(handle: (invocation: RemoteInvocation) => Promise<RemoteOutcome>): () => void;
}

/** 一段宿主发来的转发事件参数（上游 `waterfall` 帧的客户端面）。 */
export interface RemoteInvocation {
  /** 原始事件名（`approval/request`）。 */
  readonly event: string;
  /** 宿主给这次请求的关联 id（答复时带回去）。 */
  readonly eventId: string;
  /** 请求所属的 agent（客户端据此找到对应的会话作用域）。 */
  readonly agentId: string;
  /** 已投影成 JSON 安全的请求（**没有** `agent` / `signal`）。 */
  readonly request: Readonly<Record<string, unknown>>;
  /** 这条请求的取消信号（宿主撤回、或载体换代时 abort）。 */
  readonly signal: AbortSignal;
}

/** 一条请求的结论（上游 `TypertRemoteEventOutcome` 的线上形状）。 */
export type RemoteOutcome =
  | { readonly kind: "result"; readonly value?: unknown }
  | { readonly kind: "next" }
  | {
      readonly kind: "rejected";
      readonly error: { readonly name: string; readonly message: string };
    };

/**
 * 一条逻辑流的客户端面：下行逐帧 + **上行**（`send` / `end`）。
 *
 * 上行不是所有流都要（`workspace/follow` 只下行），但双向流（终端的 `terminal/attach`）靠它把键入
 * 送给宿主——上游的 `RemoteStreamHandle` 就是 `AsyncIterable & { send, end, dispose }` 这个形状。
 */
export interface RemoteStreamFace extends AsyncIterable<unknown> {
  /** 送一条上行帧（宿主按方法声明的 uplink codec 校验）。 */
  send(item: unknown): void;

  /** 半关上行（宿主那边的 uplink 迭代结束）。 */
  end(): void;
}

/** 一次 remote 请求的传输面（唯一的实现入口）。 */
@Injectable()
export abstract class RemoteTransport {
  /**
   * 调用一个 remote 方法。
   *
   * `signal` 是**取消通道**，不是超时：上游 unary 方法在 descriptor 上声明了 `cancellation` 时，
   * 宿主 handler 会读它的 `aborted`。调用方没给就由面铸一个 `new AbortController().signal`
   * （永不 abort = 不取消）。**不要在这里补超时**——上游没要求，加了会误杀长跑的 unary。
   * @param endpoint - `<组>/<方法>`。
   * @param payload - wire 载荷：`{ args: <命名参数对象> }`。
   * @param signal - 取消信号（可省；省了等于「不取消」）。
   * @returns 宿主的返回值（原样，不包 `RemoteResult`）。
   */
  abstract invoke(endpoint: string, payload: object, signal?: AbortSignal): Promise<unknown>;

  /**
   * 打开一个流式方法。
   * @param endpoint - `<组>/<方法>`。
   * @param payload - wire 载荷：`{ args: … }`。
   * @param signal - 取消信号。
   * @returns 逐帧面。
   */
  abstract openStream(endpoint: string, payload: object, signal: AbortSignal): RemoteStreamFace;

  /**
   * 订阅宿主推送。
   * @param deliver - 收到一帧时调用。
   * @returns 退订函数（实现不支持推送时是空操作）。
   */
  abstract subscribe(deliver: (channel: string, ...args: unknown[]) => void): () => void;

  /**
   * 注册要答复的转发事件。
   * @param handle - 收到一条请求时调用。
   * @returns 退订函数（实现不支持时是空操作）。
   */
  abstract answer(handle: (invocation: RemoteInvocation) => Promise<RemoteOutcome>): () => void;

  /**
   * 换装（测试 / 桌面壳用）：替换底下的传输实现。
   * @param face - 新的传输实现。
   */
  abstract use(face: RemoteTransportFace): void;
}
