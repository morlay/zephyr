// 判据：上游 `apply` 返回的 disposer 只在**行卸载**时执行，mount 期间一次都不执行。
//
// 咬的是什么：`ctx.effect(execute)` 的契约是「立即执行 execute，把它的**返回值**当作撤销登记」
// （cordis `fiber.effect`）。把上游返回的 disposer 直接交进去 = 当场撤销：上游 `apply` 里建的注册与它
// 自己的 disposer 撤的那件事在同一个 tick 里一建一撤，多数行看不出来。真机看见的是
// `client-ui-sidechat`：它的 `apply` 返回 `() => { ui.dispose(); disposeRemote() }`，于是
// `ctx.remote.$mount` 刚登记的 `sidechat/*` 两个方法被立刻撤回，`/side` 报
// `this.ctx.remote.sidechat.fork is not a function`（名字还在、方法面空了）。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { fromCordis } from "../compat/index.ts";
import { bootstrapApplication, Injectable, type Context } from "../index.ts";

describe("上游 apply 返回的 disposer", () => {
  test("mount 期间不执行，行卸载时才执行一次", async () => {
    const calls: string[] = [];
    const upstream = {
      apply: () => (): void => {
        calls.push("dispose");
      },
    };
    const Adapted = fromCordis(upstream);

    @Injectable()
    class Row extends Adapted {
      override async onInit(ctx: Context): Promise<void> {
        await this.mount(ctx);
      }
    }

    const app = await bootstrapApplication({ providers: [Row] });
    expect(calls, "mount 之后就被撤了：disposer 被当成 effect 的 setup 立即执行").toEqual([]);
    await app.dispose();
    expect(calls, "卸载时该执行一次").toEqual(["dispose"]);
  });
});
