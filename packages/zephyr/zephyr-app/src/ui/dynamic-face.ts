// 上游 `remote` 的**动态面**：`remote.<namespace>.<method>` 在运行期是 Proxy 回落出来的
// （`RemoteDefault` 的构造器按 descriptor 登记表回落，`LocalRemote` 把 namespace 挂在自己身上），
// 类型面上没有那些成员——所以这一读法收在本文件，调用方不再各写一次 `as unknown as Record<…>`。
//
// 读面只有两个：一个 namespace 的方法表（装配观测用）、一个具体方法（转发用）。
// `Remote` 是两半共用的契约（契约面 `_internal/remote.ts`），浏览器面经契约出口取它
// （type-only，运行期不留边）——面入口纪律不许 `src/client/**` 自引宿主面 `@morlay/zephyr-app/remote`。
//
// **组参数一律直接给契约类**（`@RemoteGroup` 装饰的那个类）：组名的 home 就在装饰器上，
// 各包不再为「把类换成名字」各写一份 `xxxGroupName()`。给字符串也认——只在组名本来不是契约时用
// （动态 key、测试探针）。
import { groupNameOf, isRecord, type RemoteClient } from "@morlay/zephyr-app/contract";

/** 组的两种给法：契约类（`@RemoteGroup` 装饰的类），或已经算好的组名。 */
export type RemoteGroupSubject = string | object;

/**
 * 组名：契约类按 `@RemoteGroup` 读（取不到当场抛，不把空组名带下去），字符串原样用。
 * @param subject - 契约类，或组名。
 * @returns wire 上的组名（`session`）。
 */
export function groupNameOfSubject(subject: RemoteGroupSubject): string {
  return typeof subject === "string" ? subject : groupNameOf(subject);
}

/**
 * 一个 namespace 的方法表（`remote.<组>` 那一面）。
 * @param remote - `Remote` 契约实例。
 * @param group - 契约类（`SessionEndpoint`）或组名。
 * @returns 方法名 → 可调用值；没挂这一组时 `undefined`。
 */
export function remoteNamespaceOf(
  remote: RemoteClient,
  group: RemoteGroupSubject,
): Record<string, unknown> | undefined {
  // 动态回落只在实例上（不是原型链上的声明），`Reflect.get` 是读它的正常入口。
  const face: unknown = Reflect.get(remote, groupNameOfSubject(group));
  return isRecord(face) ? face : undefined;
}

/**
 * 一个具体方法（`remote.<组>.<method>`）。
 *
 * 缺了**不静默**：没登记就抛，报错点在调用处，不漂到上游内部（`reading 'catalog'` 那种）。
 * @param remote - `Remote` 契约实例。
 * @param group - 契约类（`SessionEndpoint`）或组名。
 * @param method - 组内方法名（`create`）。
 * @returns 该方法（已从面上取出，调用时不带 `this`）。
 */
export function remoteMethodOf(
  remote: RemoteClient,
  group: RemoteGroupSubject,
  method: string,
): (...args: unknown[]) => Promise<unknown> {
  const handler = remoteNamespaceOf(remote, group)?.[method];
  if (typeof handler !== "function") {
    throw new Error(`remote.${groupNameOfSubject(group)}.${method} 还没有登记（$mount 没跑？）`);
  }
  // 包一层 async：`Reflect.apply` 的结果是 `unknown`，而这一面承诺「调用即得到 promise」；
  // `async` 顺手把这层承诺变成真类型（原来靠一句断言，把「返回的不是 promise」这件事藏了起来）。
  return async (...args: unknown[]): Promise<unknown> => Reflect.apply(handler, undefined, args);
}

/**
 * `remote:<组>` 这个 **cordis 关联服务名**（上游按它读 `ctx.remote.commands` 这类；上游 0.4 起关联服务键名
 * 用 `:` 连接，属性访问的写法仍是 `ctx.remote.commands`）。
 *
 * 名字规则只活在这里，别处不写 `"remote:" + 组名`。判据：
 * `grep -rn '"remote:[a-zA-Z]' packages --include='*.ts' | grep -v __tests__ | grep -v dynamic-face` 应为 0。
 * @param group - 契约类（`CommandsEndpoint`）或组名。
 * @returns cordis 服务名（`remote:commands`）。
 */
export function remoteNamespaceKey(group: RemoteGroupSubject): string {
  return `remote:${groupNameOfSubject(group)}`;
}
