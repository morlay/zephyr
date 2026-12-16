// 上游类型面的 ctx 收窄成本仓的 `Context`：运行期同一个对象，只是 vendor 的事件增强不进本 program。
// 判据是各 spec 用到的那几个方法（cordis 的方法混入）。
import type { Context } from "@morlay/zephyr";

/**
 * 把上游类型面的 ctx 收窄成本仓的 `Context`。
 * @param ctx - 上游类型面的 ctx（`agent.ctx` 这类）。
 * @returns 本仓的 ctx 类型（`on` / `waterfall` 这些成员在）。
 * @throws Error 缺成员时抛。
 */
export function contextOf(ctx: unknown): Context {
  if (isContext(ctx)) return ctx;
  throw new Error(
    "spec：ctx 缺 cordis 的方法面（get / provide / on / effect / extend / plugin）",
  );
}

/**
 * cordis 方法面的形状判据。
 * @param value - 反射读到的值。
 * @returns 六个方法都在为 `true`。
 */
function isContext(value: unknown): value is Context {
  if (typeof value !== "object" || value === null) return false;
  return ["get", "provide", "on", "effect", "extend", "plugin"].every(
    (name) => typeof Reflect.get(value, name) === "function",
  );
}
