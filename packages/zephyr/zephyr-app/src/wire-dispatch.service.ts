// `WireDispatch` 的默认实现：把一条原始载荷交给上游 gateway 分派。
//
// 为什么是独立一行而不是让 `ApiGatewayDefault` 兼这个契约：一个实现类只能 `extends` 一个契约
// （`token.ts` 的 `tokenMetaOf`），而 `ApiGatewayDefault` 的契约是上游 `typertGateway` 的投影；
// 这条能力是自造的，另立一行才是它的默认实现。
//
// 它**不 mount 上游插件**：`typertGateway` 令牌的值就是上游实例（`bindFace` 换过去的 `kFace`），
// 私有分派面 `dispatchRpc` 在那份值上，这里按运行期形状取它——取不到就是静默错（`$events/result`
// 永不结算），所以当场抛。
import { inject, Injectable } from "@morlay/zephyr";
import { isObjectLike, TypertGateway, WireDispatch } from "@morlay/zephyr-app/contract";
import type { ConnectionRpcResult } from "@deepseek-ai/dsh-client-connection";
import type { InvokeRemoteRequest } from "@deepseek-ai/dsh-api-gateway/types";

/** 上游实例上我们够得到的那一条（`dispatchRpc` 在上游是私有方法）。 */
interface UpstreamRpcDispatch {
  dispatchRpc(
    endpoint: string,
    payload: unknown,
    signal: AbortSignal,
    peer: InvokeRemoteRequest["peer"],
  ): Promise<ConnectionRpcResult<unknown>>;
}

/**
 * 运行期判据：这个值是不是上游的分派面。
 * @param value - `typertGateway` 令牌的值。
 * @returns 是不是分派面。
 */
function isUpstreamRpcDispatch(value: unknown): value is UpstreamRpcDispatch {
  return isObjectLike(value) && typeof Reflect.get(value, "dispatchRpc") === "function";
}

/** 自研载体（mux）的 wire 入口：把一条原始载荷交给上游分派。 */
@Injectable()
export class WireDispatchDefault extends WireDispatch {
  private readonly gateway = inject(TypertGateway);

  /**
   * 把一条原始载荷交给上游分派。
   * @param endpoint - 端点名（wire 名字）。
   * @param payload - 原始载荷。
   * @param signal - 取消信号。
   * @param peer - 上游 peer 作用域。
   * @returns 上游的 RPC 结果。
   * @throws `typertGateway` 的值上没有私有分派面。
   */
  async dispatch(
    endpoint: string,
    payload: unknown,
    signal: AbortSignal,
    peer: InvokeRemoteRequest["peer"],
  ): Promise<ConnectionRpcResult<unknown>> {
    const gateway: unknown = this.gateway;
    if (!isUpstreamRpcDispatch(gateway))
      throw new Error(
        "wire-dispatch: typertGateway 的值上没有 dispatchRpc（$events/result 无处结算）",
      );
    return await gateway.dispatchRpc(endpoint, payload, signal, peer);
  }
}
