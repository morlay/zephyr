/**
 * `Slots` 契约面覆盖：九个成员都要能用（不是"存在"，是"可调用"）。
 *
 * 这条用例的存在理由：`installLocale is not a function` 曾经一路漏到运行时——契约面成员从没被断言过。
 *
 * 四个 describe 只读同一份 `SlotsDefault` 装配（各自写的是互不重叠的成员），装一次就够。
 */
import { LayoutDefault } from "../layout.service.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";
import { provideUi } from "../provide.ts";
import { bootstrapApplication, without } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { onTestFinished } from "vitest";
import { registerAtRuntime } from "../slot-registration.ts";
import { SlotsClient as Slots } from "@morlay/zephyr-ui/contract";
import type { SlotsRuntimeFace } from "../slot-registration.ts";
import { slotsOfCtx } from "./support/ctx-slots.ts";

/**
 * 每个用例一份 `Slots` 装配（装配便宜，用完随用例卸）。
 * @returns 契约面。
 */
async function slotsOf(): Promise<Slots> {
  const app = await bootstrapApplication({
    providers: [...provideUi(without(LayoutDefault)), ConfigFormsStub, RemoteStub],
    timeoutMs: 8_000,
  });
  onTestFinished(() => app.dispose());
  // **装配根的 `ctx.slots` 属性读**（traceable 代理），不是 `app.get(Slots)`（令牌表原值）：
  // 撤销归属靠代理把 `this.ctx` 换成调用方（`utils.ts:170-176`），生产路径走的也是这条。
  return slotsOfCtx(app.ctx);
}

describe("Slots 契约面", { timeout: 10_000 }, () => {
  test("九个成员都能读到，且方法可调用", async () => {
    const slots = await slotsOf();
    for (const key of [
      "entries",
      "inject",
      "install",
      "installLocale",
      "installScope",
      "provideRoot",
      "register",
      "registerFactory",
      "subscribe",
    ] as const) {
      expect(typeof slots[key], key).toBe("function");
    }
  });

  test("register 接受组件对象与声明 options（root 内建已声明）", async () => {
    const slots = await slotsOf();
    const Component = (): null => null;
    const dispose = registerAtRuntime(slots, { name: "root", id: "test" }, Component);
    expect(slots.entries("root").length).toBe(1);
    dispose();
    expect(slots.entries("root").length).toBe(0);
  });

  test("installLocale：装配已装 locale 面（LocaleDefault），再装按上游语义抛错（boot-once）", async () => {
    const slots = await slotsOf();
    // 面照上游 `LocaleFace` 写：`getSnapshot` 给的是 `{ revision }`（渲染器按它判断要不要重取）。
    const face: Parameters<Slots["installLocale"]>[0] = {
      bind: () => () => "",
      getSnapshot: () => ({ revision: 1 }),
      subscribe: () => () => {},
    };
    expect(() => slots.installLocale(face)).toThrow(/already installed/u);
  });
});

describe("作用域安装", { timeout: 10_000 }, () => {
  test("installScope 的撤销归行 fiber：行卸载后同一 scope 能重装", async () => {
    const app = await bootstrapApplication({
      providers: [...provideUi(without(LayoutDefault)), ConfigFormsStub, RemoteStub],
      timeoutMs: 8_000,
    });
    onTestFinished(() => app.dispose());
    const adapter: Parameters<Slots["installScope"]>[1] = {
      current: {
        getSnapshot: () => ({ key: undefined, hooks: {}, keyedHooks: {}, props: {} }),
        subscribe: () => () => {},
      },
      bindingSource: () => adapter.current,
    };
    // 在一个**独立的行 fiber** 上装：`ctx.slots` 是那个 fiber 的 ctx 上的属性读（useSite = 它），
    // 于是撤销挂在这个 fiber 上——这正是 caller-fiber 语义的判据。
    const holder = app.ctx.plugin({
      name: "probe:scope-holder",
      apply: (c: object) => {
        const face: SlotsRuntimeFace = slotsOfCtx(c);
        face.installScope("probe", adapter);
      },
    });
    await holder;
    await holder.dispose();
    // 卸载后能重装 = 撤销真的跟着走了（旧实现返回 disposer、挂在 SlotsDefault 自己 fiber 上时会撞）。
    expect(() => {
      const face: SlotsRuntimeFace = slotsOfCtx(app.ctx);
      face.installScope("probe", adapter);
    }).not.toThrow();
  });
});
