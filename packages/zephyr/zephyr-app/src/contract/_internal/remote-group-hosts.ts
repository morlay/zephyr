// 已装配的服务面里，`@RemoteGroup` 的宿主实例（按 `store` 的登记顺序）。
//
// 两半（宿主执行面 / 客户端 API 面）都要遍历同一批实例，所以这条读法单独一个纯函数住包根：
// 它只读 ctx 的 `reflect.store`，不认识任何域，也不碰服务。
import { rootContextKey, type Context } from "@morlay/zephyr";
// **相对引到同面的文件**：契约面自己的纯值不走 `@morlay/zephyr-app/contract` 出口（那是给面外消费方的，
// 自引会成环）。
import { isObjectLike, isRecord, propertyOf } from "./shape.ts";
import { isRemoteGroupHost } from "./remote-decorators.ts";

/**
 * 挑出标了 `kRemoteGroupHost` 的已装配实例。
 *
 * 只认**类自己**标了 `@RemoteGroup` 的：`@RemoteClient()` 的消费形态 `extends` 契约、会继承契约上的标记，
 * 它不是宿主（见 `isRemoteGroupHost`）。读 `store` 而不是 `ctx.get(...)`：`ctx.get` 会把服务包成 traceable 代理，
 * 而标记在**类**上。`ReflectService.store` 是 symbol-keyed，`Object.values` 拿不到东西，必须 `ownKeys`。
 * @param ctx - 读它的根。
 * @returns 宿主实例（去重、稳定顺序）。
 */
export function remoteGroupHostsOf(ctx: Context): object[] {
  const reflect = propertyOf(ctx[rootContextKey], "reflect");
  const store = propertyOf(reflect, "store");
  if (!isRecord(store)) return [];
  const found: object[] = [];
  for (const key of Reflect.ownKeys(store)) {
    const value = propertyOf(Reflect.get(store, key), "value");
    if (!isObjectLike(value) || found.includes(value)) continue;
    if (!isRemoteGroupHost(propertyOf(value, "constructor"))) continue;
    found.push(value);
  }
  return found;
}
