// `remote.$on` 的**推送订阅**收窄：对话域里「宿主推的事件」只走这里。
//
// 组面就位的读法不在这里：消费方注入 `@morlay/zephyr-app/ui` 的 `RemoteGroupFaces`（只声明要哪一组、
// 未就位同一错误面 `RemoteGroupNotReadyError`）。本文件只留 `$on` 这一个口——契约上的事件名联合在本仓
// 是空集（`TypertRemoteEventSelection` 的声明合并挂在 `@deepseek-ai/dsh-typert-protocol` 包根，契约却从
// `/types` 子路径取那个接口），所以按**实现面**调用一次：方法在不在由判据守，不在就当场抛。
import type { RemoteClient } from "@morlay/zephyr-app/ui";

/**
 * 订阅宿主推送的一个频道（契约的 `$on`）。
 * @param remote - `RemoteClient` 契约实例。
 * @param channel - 频道名（`api-session/added` 这类）。
 * @param listener - 收到一帧时的回调。
 * @returns 退订函数。
 * @throws 实现面没有 `$on`，或它没回退订函数。
 */
export function subscribePushOf(
  remote: RemoteClient,
  channel: string,
  listener: (...args: never[]) => unknown,
): () => void {
  const on: unknown = Reflect.get(remote, "$on");
  if (typeof on !== "function") {
    throw new Error("remote 面缺 $on：客户端 remote 行没装（provideClientRemote）？");
  }
  const off: unknown = on.call(remote, channel, listener);
  if (typeof off !== "function") {
    throw new Error(`remote.$on(${channel}) 没返回退订函数`);
  }
  return () => {
    off();
  };
}
