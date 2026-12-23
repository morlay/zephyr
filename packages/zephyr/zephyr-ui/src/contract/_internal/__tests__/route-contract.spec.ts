// 判据：路由表值是纯值、`@PageRoute` 元数据从类上读、`Router` 令牌可注入且形状写清、
// `seatLoader()` 与 `seatComponent()` 并列。运行期只跑装配期不跑 React 渲染（类型形状靠 `expectTypeOf` 与 `@ts-expect-error`）。
import { expectTypeOf } from "vitest";
import {
  bootstrapApplication,
  stub,
  type ProviderEntry,
  type ProviderFeature,
} from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import type { ReactNode } from "react";
import {
  PageRoute,
  kPageRoute,
  pageRouteDeclarationOf,
  type PageRouteDeclaration,
  type PageRouteSlots,
  type PageRouteSpec,
  type PageRouteTable,
} from "../page-route.ts";
import {
  Router,
  type ProvideRouter,
  type RouterMatch,
  type RouterParams,
  type RouterQueryZone,
} from "../router.ts";
import { Seat, Slot, SlotPosition, SlotSeat, type SeatLoaderModule } from "../slots/slot.ts";

// ---- 样本：`main` 位置 + 一个分节位置 + 三个座位 ----

@Slot({ key: "main", kind: "keyed" })
abstract class MainSlot extends SlotPosition {}

@Slot({ key: "settings.section", kind: "list" })
abstract class SettingsSectionSlot extends SlotPosition {}

/** 设置页座位：`@Seat` 说它填 `main` 的哪一格，`@PageRoute` 说它绑哪条地址。 */
@Seat(MainSlot, { entry: { entry: "settings" } })
@PageRoute("/settings")
class SettingsPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return null;
  }
}

/** root 页面：`""` 等于路由表里 `path: ""` 的那一条（当前会话）。 */
@Seat(MainSlot, { entry: { entry: "conversation" } })
@PageRoute("")
class RootPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return null;
  }
}

/** 没有 `@PageRoute` 的普通座位，同时观察 `seatLoader()` 的缺省。 */
@Seat(MainSlot, { entry: { entry: "other" } })
class PlainSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return null;
  }

  /** 缺省值（基类那条实现）的读口：`seatComponent()` 给 `undefined` 时 `seatLoader()` 也给 `undefined`。 */
  loader(): Promise<SeatLoaderModule> | undefined {
    return this.seatLoader();
  }
}

/** 一个普通组件（`seatLoader()` resolve 出来的东西）。 */
function LazyComponent(): ReactNode {
  return null;
}

/** 按需加载的座位：重写 `seatLoader()` 而不动 `seatComponent()`。 */
class LazyPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return null;
  }

  protected override seatLoader(): Promise<SeatLoaderModule> {
    return Promise.resolve({ default: LazyComponent });
  }

  /** 重写那条实现的读口。 */
  loader(): Promise<SeatLoaderModule> | undefined {
    return this.seatLoader();
  }
}

describe("路由表值是纯值", () => {
  const table: PageRouteTable = [
    { path: "", key: "conversation" },
    { path: "/conversations", key: "conversations" },
    { path: "/conversations/{id}", key: "conversations" },
    {
      path: "/settings/{section}",
      key: "settings",
      slots: [SettingsSectionSlot, { position: SettingsSectionSlot, param: "section" }],
    },
  ];

  test("每条是 path / key / slots；同一 key 可被多条路径引用", () => {
    expect(table.map((spec) => spec.path)).toEqual([
      "",
      "/conversations",
      "/conversations/{id}",
      "/settings/{section}",
    ]);
    expect(table.filter((spec) => spec.key === "conversations")).toHaveLength(2);
    expect(table[3]?.slots).toEqual([
      SettingsSectionSlot,
      { position: SettingsSectionSlot, param: "section" },
    ]);
  });

  test("类型形状", () => {
    expectTypeOf<PageRouteSpec["path"]>().toEqualTypeOf<string>();
    expectTypeOf<PageRouteSpec["key"]>().toEqualTypeOf<string>();
    expectTypeOf<PageRouteSpec["slots"]>().toEqualTypeOf<PageRouteSlots | undefined>();
    expectTypeOf<PageRouteTable>().toEqualTypeOf<readonly PageRouteSpec[]>();
    // `@ts-expect-error` 反证：`slots` 的项只能是位置类或 `{ position, param }`
    const bad: PageRouteSpec = {
      path: "/x",
      key: "x",
      // @ts-expect-error 字符串不是位置类，也不是 `{ position, param }`
      slots: ["settings.section"],
    };
    expect(bad.path).toBe("/x");
  });
});

describe("`@PageRoute(path, { slots? })`：座位与地址的绑定", () => {
  test('元数据从类上读，`""` 是 root，没标的是 `undefined`', () => {
    expect(kPageRoute).toBe(Symbol.for("zephyr.page-route"));
    expect(pageRouteDeclarationOf(SettingsPageSeat)).toEqual({ path: "/settings" });
    expect(pageRouteDeclarationOf(RootPageSeat)).toEqual({ path: "" });
    expect(pageRouteDeclarationOf(PlainSeat)).toBeUndefined();
  });

  test("读口与目标的类型形状", () => {
    expectTypeOf(pageRouteDeclarationOf(SettingsPageSeat)).toEqualTypeOf<
      PageRouteDeclaration | undefined
    >();
    expectTypeOf<PageRouteDeclaration["path"]>().toEqualTypeOf<string>();
  });

  test("不是座位的类标不了 `@PageRoute`", () => {
    class NotASeat {}
    // @ts-expect-error 位置类不是座位（没 `extends SlotSeat<…>`）
    PageRoute("/settings")(NotASeat);
  });
});

describe("`Router` 令牌：匹配结果、query 键域读写与导航", () => {
  test("是装配令牌：按它 provide 的值能按令牌取回", async () => {
    const fake = stub(Router, { match: () => undefined });
    const app = await bootstrapApplication({ providers: [{ provide: Router, useValue: fake }] });
    expect(app.get(Router)).toBe(fake);
    await app.dispose();
  });

  test("形状：当前路由与参数、命名空间读写、push / replace", () => {
    function drive(router: Router): void {
      const match: RouterMatch | undefined = router.match();
      if (match !== undefined) {
        expectTypeOf(match.route).toEqualTypeOf<PageRouteSpec>();
        expectTypeOf(match.params).toEqualTypeOf<RouterParams>();
        void match.route.path;
        void match.params.id;
      }
      const zone: RouterQueryZone = router.query("right");
      void zone.read("tabs");
      void zone.entries();
      zone.write("tabs", "a,b");
      zone.write("tabs", undefined);
      void router.onChange(() => undefined);
      router.push("/settings/models");
      router.replace("/settings/general");
    }
    function wrong(router: Router): void {
      // @ts-expect-error 导航只收地址字符串
      router.push(42);
      // @ts-expect-error query 的值是字符串，清键传 `undefined`
      router.query("right").write("tabs", 42);
    }
    // 上面两组 `@ts-expect-error` 是反证：错误一旦消失，它会报「未使用的 expect-error」。
    expectTypeOf(drive).toBeFunction();
    expectTypeOf(wrong).toBeFunction();
  });
});

describe("座位按需加载面", () => {
  test("缺省与 `seatComponent()` 一样给 `undefined`，重写那条生效", async () => {
    expect(new PlainSeat().loader()).toBeUndefined();
    await expect(new LazyPageSeat().loader()).resolves.toEqual({ default: LazyComponent });
  });

  test("类型：`seatLoader()` 只返回组件或带 `default` 的模块", () => {
    class WrongSeat extends SlotSeat<typeof MainSlot> {
      override renderSeat(): ReactNode {
        return null;
      }

      protected override seatLoader(): Promise<SeatLoaderModule> {
        // @ts-expect-error 既不是组件，也不是带 `default` 的模块
        return Promise.resolve({ component: LazyComponent });
      }
    }
    expectTypeOf(WrongSeat).toBeConstructibleWith();
  });
});

describe("`provideRouter` 的签名（实现在 `@morlay/zephyr-ui/ui`）", () => {
  test("路由表加 feature，出 provider 清单", () => {
    expectTypeOf<ProvideRouter>().toBeFunction();
    // `provideRouter()` 不收参数（地址声明在座位类上）：参数表只剩可变 feature。
    expectTypeOf<Parameters<ProvideRouter>[0]>().toEqualTypeOf<ProviderFeature>();
    expectTypeOf<ReturnType<ProvideRouter>>().toEqualTypeOf<ProviderEntry[]>();
  });
});
