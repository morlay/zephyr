// 自研载体的 **wire 分派缝**：把一条原始载荷交给上游 gateway 分派。
//
// 为什么不是 `TypertGateway` 的成员：上游 `gateway` 的公开面只到 `invoke` / `stream`，
// 真正结算 `$events/result` 的 `dispatchRpc` 是**私有方法**；自研 mux（`MuxServer` + `RemoteHandlers`）
// 要把收到的原始载荷交回那条私有的分派路径，这条能力上游没有对应面可投影，只能另立契约、由适配行
// （`ApiGatewayDefault`）桥接（框架层红线④：多出来的能力不往投影契约上加）。
//
// 消费者只有两类：自研 mux 的宿主侧与测试支撑（`testing/two-sided`）。浏览器半不取它。
import type { InvokeRemoteRequest } from "@deepseek-ai/dsh-api-gateway/types";
import type { ConnectionRpcResult } from "@deepseek-ai/dsh-client-connection";
import { Injectable } from "@morlay/zephyr";
// 契约归属：本仓自造 —— 上游没有这个服务面（是另立的能力，不是投影）；出处见 ./index.ts 的对应那一条。

/**
 * 一条原始载荷的上游分派入口（答复由上游 gateway 内部的 `remoteEventClients` 结算）。
 *
 * **不带注册名**：`@Injectable({ name })` 的 name 是 `Context` 键，只给"上游那个服务"的投影契约用；
 * 本契约上游没有对应服务（`dispatchRpc` 是私有方法），自造能力不该占一个服务键。
 */
@Injectable()
export abstract class WireDispatch {
  /**
   * 把一条原始载荷交给上游分派。
   * @param endpoint - 端点名（`$events/result` 这类 wire 名字，不是 Remote 方法名）。
   * @param payload - 原始载荷（已按 wire 形态组好，本层不解释它）。
   * @param signal - 取消信号（上游据此判对端是否还在）。
   * @param peer - 上游的 peer 作用域（`assertPeerLive` 读它的 `signal`，事件那条路读 `principal`）。
   * @returns 上游的 RPC 结果（成功带值、失败带错误码；分派本身不抛）。
   */
  abstract dispatch(
    endpoint: string,
    payload: unknown,
    signal: AbortSignal,
    peer: InvokeRemoteRequest["peer"],
  ): Promise<ConnectionRpcResult<unknown>>;
}
