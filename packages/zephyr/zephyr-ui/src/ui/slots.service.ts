// `slots` 的**实现行**：上游 `SlotRegistry` 的接管（`fromCordis` + `callerCtx`），本层不再自写一份。
//
// 为什么是接管而不是照抄：上游 `SlotRegistry` 本身就是完全通用的（不认识任何业务域、构造只要 `ctx`、
// 构造里 `super(ctx, 'slots')` 自己发布）。照抄一份的代价是每次上游改它我们都要跟，而「行为完全一致」
// 最便宜的兑现方式就是同一份实现。
//
// 这一行**不依赖任何上游服务**，所以 `fromCordis` 给上游 `SlotRegistry` 是真 ctx（无 deps 不包
// `withDeps` 代理）：`register()` / `installScope()` / `installLocale()` 靠 `this.ctx.effect(...)` 把撤销
// 挂到调用方 fiber（`SlotRegistry extends Service` 带 tracker，`Reflect.get` 每次返回 traceable 代理）。
// 走代理会让方法被 `.bind(target)`、`this.ctx` 冻在行 ctx 上 → 撤销挂错 fiber、`registrant` 变成行名。
//
// 接管层实例（`SlotsWithScopeLedger`，见 `slots.provide.ts`）只多一笔 scope adapter 台账——理由在那边写；
// 这里只负责把上游 `SlotRegistry` 装成 `slots` 这个契约面。
import { Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SlotsClient as Slots } from "@morlay/zephyr-ui/contract";
import { SlotsWithScopeLedger } from "./slots.provide.ts";

/** `slots` 的实现：上游 `SlotRegistry` 的接管（`SlotsWithScopeLedger`）；无 deps，保留调用方 ctx 的撤销语义。 */
@Injectable()
export class SlotsDefault extends fromCordis(Slots, SlotsWithScopeLedger) implements OnInit {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}
