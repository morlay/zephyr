// `RemoteClient` 的按名字读口：全包的「取一条 face」「订阅一条推送」只走这里。
//
// 为什么还需要它：契约**故意不列 namespace**，也不给按名字查的方法（那会退化成 service locator）——
// 每个 namespace 由一条 `@RemoteGroup` 各自成契约，运行期才由 `RemoteClient` 的实现按 `$mount` 登记的
// descriptor 回落出来，静态面上没有这些成员可写。
//
// 读法本身归框架（`@morlay/zephyr-app/ui` 的 `remoteNamespaceOf`）：本文件只**转发**它，再加两件框架不提供的
// 收窄与推送订阅，调用方因此不必各自写一份 `Reflect.get`。
//
// **组参数直接给契约类**（`SessionEndpoint`）：组名的 home 是那个类上的 `@RemoteGroup`。
import { remoteNamespaceOf, type RemoteClient } from "@morlay/zephyr-app/ui";

/**
 * 上游 `RemoteClient` 的一个 namespace 面（`remote.<组>`）。
 * @param remote - `RemoteClient` 契约实例。
 * @param group - 契约类（`SessionEndpoint`）或组名。
 * @returns 成员名 → 成员；这一组还没 `$mount` 时 `undefined`。
 */
export function namespaceOf(
  remote: RemoteClient,
  group: string | object,
): Record<string, unknown> | undefined {
  return remoteNamespaceOf(remote, group);
}

/**
 * 判一张 namespace 面答得出**调用方要用的那几个成员**。
 *
 * 面本身只有「成员名 → 值」的知识（动态回落出来的），调用方按自己读的方法收窄——但收窄要**判**：
 * 这些名字必须答得出函数。判不过说明这一组还没 `$mount`（或服务端版本不配对），调用方当场抛，
 * 别在 `undefined` 上调下去。
 * @param face - `namespaceOf` 给出的面（或 `undefined`）。
 * @param members - 调用方要用的成员名。
 * @returns 收窄结果（`face` 是 `false` 分支上的类型保持不变）。
 */
export function hasNamespaceMembers<T extends object>(
  face: Record<string, unknown> | undefined,
  members: readonly string[],
): face is T & Record<string, unknown> {
  return (
    face !== undefined && members.every((name) => typeof Reflect.get(face, name) === "function")
  );
}

/** 等一组挂上时最多探几轮（每轮一个宏任务）：挂不上就是最小装配 / 替身，等到这里就作罢。 */
const WAIT_TICKS = 50;

/**
 * 等某个 namespace 被 `$mount` 登记（已经登记就立即兑现）。
 *
 * 为什么要等：组是**各行分别挂**的，而装配器对同步 `onInit` 的下一行不会留出时间——微任务级的一次读取
 * 常常早于挂载行。契约不列 `whenNamespace`（那只在实现类上），所以这里按**读面**探：探到就走，
 * `WAIT_TICKS` 轮还探不到就作罢（最小装配、或用替身换掉了挂载行——与旧口径一致：不兑现、不报错）。
 * @param remote - `RemoteClient` 契约实例。
 * @param group - 契约类（`SessionEndpoint`）或组名。
 * @returns 探到或放弃时兑现（不 reject）。
 */
export function whenNamespaceOf(remote: RemoteClient, group: string | object): Promise<void> {
  if (namespaceOf(remote, group) !== undefined) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let ticks = 0;
    const probe = (): void => {
      if (namespaceOf(remote, group) !== undefined || ticks >= WAIT_TICKS) {
        resolve();
        return;
      }
      ticks += 1;
      setTimeout(probe, 0);
    };
    setTimeout(probe, 0);
  });
}

/**
 * 订阅宿主推送的一个频道（契约的 `$on`）。
 *
 * `$on` 在契约上是 `$on<Event extends TypertRemoteEvent>(event: Event, …)`，而那份事件名联合在本仓是**空集**
 * （`TypertRemoteEventSelection` 的声明合并挂在 `@deepseek-ai/dsh-typert-protocol` 包根，契约却从 `/types`
 * 子路径取那个接口），所以按**实现面**调用一次：方法在不在由判据守，不在就当场抛。
 * 契约侧补齐后这一段换成直接调用（回报里已记这条）。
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
