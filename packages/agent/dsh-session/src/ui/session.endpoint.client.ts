// `SessionEndpoint` 的**客户端形态**：只消费、不实现。
//
// 只有两个方法自己写（`follow` / `control`）：`@RemoteClient()` 生成的转发走 `face()`——即装载行挂上之后
// 的 `remote.session` 调用面（按 descriptor 拼命名参数、直接给逐帧句柄）。两个流式方法在
// `@RemoteClient()` 的 unary 兜底里不成立（`invoke` 只带第一个实参、没有逐帧通道），所以显式转发。
//
// **这一组的 wire 描述符只有上游那一份**（宿主侧实现就是上游控制器，见 `endpoint/session-controller.remote.ts`）：
// 契约上的 `loadTypertRemote` 指的就是它，装载行照它挂。不再从我们的组契约编译第二份——两份对不上时只在运行时炸，
// `session/list` 的 `_request` vs `request` 就是这么来的。
//
// 组名的 home 是契约上的 `@RemoteGroup({ name })`：这里从契约读（`remoteGroupNameOf`），不另写一份字符串。
//
// `remote` 字段在这里显式声明：契约类不继承 `RemoteClientBase`（那个基类带 `inject(Remote)`，
// 而契约被宿主侧共用，宿主没有 `Remote` 这个服务）。

import { remoteNamespaceOf } from "@morlay/zephyr-app/ui";
import { groupNameOf, remoteClientOf } from "@morlay/zephyr-app/contract";
import { SessionEndpoint } from "@morlay/dsh-session/endpoint";
import type {
  SessionControlFrame,
  SessionFollowFrame,
  SessionFollowRequest,
} from "@morlay/dsh-session/endpoint";

/**
 * 判据：值能不能当流式方法面用（本组真正被调的那几个方法在）。
 * @param value - `remote.<组名>` 的方法表。
 * @returns 能不能当 `SessionStreamFace` 用。
 */
function isStreamFace(value: unknown): value is SessionStreamFace {
  if (typeof value !== "object" || value === null) return false;
  // 判据查的是**本文件真正转发的那两条流**（`follow` / `control`）：名字写错会让每次调用都「还没挂载」。
  return ["follow", "control"].every((name) => typeof Reflect.get(value, name) === "function");
}

/**
 * 取流式方法面。
 * @param value - 方法表。
 * @returns 方法面，或 `undefined`（还没挂载）。
 */
function streamFaceOf(value: unknown): SessionStreamFace | undefined {
  return isStreamFace(value) ? value : undefined;
}
/** `remote.session` 面里本文件手写的那两条流（其余方法由生成的转发覆盖）。 */
interface SessionStreamFace {
  // 末尾那个取消通道在契约上是**可选**的（载具注入，不是 wire 参数）：生成物的签名是 `_signal?`，
  // 本地面必须跟着放宽，否则 `...args` 展开时 `AbortSignal | undefined` 传不进必填形参。
  follow(request: SessionFollowRequest, signal?: AbortSignal): AsyncIterable<SessionFollowFrame>;
  control(signal?: AbortSignal): AsyncIterable<SessionControlFrame>;
}

/** `session` 组的客户端契约实例。 */
export class SessionEndpointClient extends remoteClientOf(SessionEndpoint) {
  /** 转发目标：`@RemoteClient()` 生成的方法都走 `remote.<组名>` 面（`face()`）；流式方法自己转发同一面。 */
  /**
   * 这一组的面挂上没有（挂载归装载行，装配完成前读它就是 `false`）。
   * @returns 有面时 `true`。
   */
  get mounted(): boolean {
    return remoteNamespaceOf(this.remote, this.groupName()) !== undefined;
  }

  // 流式方法同步返回逐帧面（与上游 `RemoteStreamHandle` 同形，多出 `send` / `end` / `dispose`）。

  override follow(
    ...args: Parameters<SessionEndpoint["follow"]>
  ): ReturnType<SessionEndpoint["follow"]> {
    return this.face().follow(...args);
  }

  override control(
    ...args: Parameters<SessionEndpoint["control"]>
  ): ReturnType<SessionEndpoint["control"]> {
    return this.face().control(...args);
  }

  /**
   * 读一页历史（上游 `SessionManager` 按这个名字取用；wire 上仍走 `session/page`）。
   *
   * 客户端 API 名 ≠ wire 方法名，这层差异由**客户端形态**负责：`LiveSessionRemotes` 与其它消费方
   * 直通，不必各自知道这个别名。
   * @param args - 与 `page` 相同的实参。
   * @returns 与 `page` 相同的应答。
   */
  readPage(...args: Parameters<SessionEndpoint["page"]>): ReturnType<SessionEndpoint["page"]> {
    return this.page(...args);
  }

  /**
   * `remote.<组名>` 的调用面。
   *
   * 缺了**不静默**：没挂上就抛在调用处，不漂成上游内部的 `Cannot read properties of undefined`。
   * @returns 这一组的流式方法面。
   */
  private face(): SessionStreamFace {
    // 一次断言：`remote.<组名>` 的方法表就是这一面（`Record<string, unknown>` → 契约面）；
    // 缺了在下面抛，不收窄成双断言。
    const face = streamFaceOf(remoteNamespaceOf(this.remote, this.groupName()));
    if (face === undefined) {
      throw new Error(
        `remote.${this.groupName()} 还没有挂载：等 remote.whenNamespace("${this.groupName()}") 之后再调用`,
      );
    }
    return face;
  }

  /**
   * 组名。唯一 home 是契约上的 `@RemoteGroup({ name })`——这里从契约读，不另写一份字符串。
   * @returns wire 上的组名（`session`）。
   */
  private groupName(): string {
    return groupNameOf(this.constructor);
  }
}
