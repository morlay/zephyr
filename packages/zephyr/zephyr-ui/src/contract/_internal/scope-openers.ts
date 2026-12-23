// 契约归属：本仓自造 —— 「按插槽作用域名注册的 opener」注册表。
//
// 地址的参数值要落到某个作用域的资源上（如 `/conversations/{id}` 的 `{id}` 是 `session` 作用域的会话键），
// 但框架层不认识任何域、也不认任何 `main` 键：作用域名由页面在 `@PageRoute(path, { scope })` 里声明，
// opener 由该域的行注册进来。路由行只做通用的投射：`open(scope, 参数值)`。
import { Injectable } from "@morlay/zephyr";
import type { SlotScopeName } from "./slots/slot.ts";

/** 会话作用域的名字（`@PageRoute(..., { scope: SESSION_SCOPE_NAME })` 与会话域注册 opener 都用它）。 */
export const SESSION_SCOPE_NAME = "session" satisfies SlotScopeName;

/** 一个作用域的 opener：把「地址参数里的那个资源键」打开的动作。 */
export interface ScopeOpener {
  /**
   * 打开一个资源键（如把某个会话设为当前会话）。
   *
   * 可以是异步的（如等会话目录就绪）：路由行**不 await、不冒泡**它抛的错 / 拒的 Promise——
   * 首帧没就绪时静默跳过，作用域键变化后路由行会再投射一次。
   * @param key - 地址参数里的键。
   */
  open(key: string): void | Promise<void>;
}

/** 按插槽作用域名（与 `@SlotScope({ name })` 的 `name` 同名）注册的 opener 注册表。 */
@Injectable()
export abstract class ScopeOpeners {
  /**
   * 注册一个作用域的 opener（随行撤销）。
   * @param scope - 作用域名（与 `@SlotScope({ name })` 同名，如 `"session"`）。
   * @param opener - 那个作用域的打开动作。
   * @returns 撤销函数。
   * @throws 同一 `scope` 已经注册过（重复注册即抛）。
   */
  abstract register(scope: SlotScopeName, opener: ScopeOpener): () => void;

  /**
   * 按作用域打开一个资源键；没有该 `scope` 的注册时**跳过不抛**。
   * @param scope - 作用域名。
   * @param key - 地址参数里的键。
   */
  abstract open(scope: SlotScopeName, key: string): void;
}
