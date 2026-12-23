// 路由行的装配入口：`provideRouter(...features)`。
//
// **不收地址表**：地址模式声明在座位类的 `@PageRoute(path, { slots })` 上，`SlotSeat.onInit` 装配期把它
// 登记到 `SlotRegistrar`，路由行自己从登记表建内存地址表（一份真源，不在装配面写第二份）。
//
// 清单三项：只读表读口（路由行装配期把建好的表填进去，座位按它反查地址）、`ScopeOpeners`（按作用域名注册的
// opener 注册表：任何行都能注入它注册自己作用域的 opener）、地址驱动（`RouterHistory`：默认浏览器那条
// `createBrowserHistory()`，测试覆盖成 `createMemoryHistory(...)`）与路由行本身。
// 装配面把 `provideRouter()` 写在**页面座位之后**（路由行 `onInit` 从登记表建表并校验 `main` 的条目）。
// ⚠️ 带 `inject.optional(Router)` 的行也**不能**排在 `@PageRoute` 页面座位之前：它会把路由行提前实例化，
// `RouterDefault.onInit` 早于座位登记 → 地址表只剩内置 root（所有页面地址都会判未匹配）。
// `provideUi()` 不含这一行——装配面显式装。
import type { History } from "history";
import { createBrowserHistory } from "history";
import { provide, type ProviderEntry, type ProviderFeature } from "@morlay/zephyr";
import { PageRouteTableRef, RouterHistory, type ProvideRouter } from "@morlay/zephyr-ui/contract";
import { RouterDefault } from "./router/router.service.ts";
import { ScopeOpenersDefault } from "./router/scope-openers.service.ts";

/** 默认地址驱动：浏览器那条 history（每条应用装配一份，见 {@link provideRouter}）。 */
function browserHistory(): History {
  return createBrowserHistory();
}

/**
 * 路由行的装配入口：只叠 feature，出 provider 清单。
 * @param features - 行变换（`configure(...)` / `without(...)`）。
 * @returns provider 清单。
 */
export const provideRouter: ProvideRouter = (...features: ProviderFeature[]): ProviderEntry[] => [
  ...provide(
    // 只读表读口的盒子：路由行 `onInit` 把建好的地址表填进去（`Reflect.set`），座位按它反查地址。
    [
      { provide: PageRouteTableRef, useValue: { table: [] } },
      // 地址驱动的默认实现（浏览器）；测试 `without(RouterHistory)` 后给自己的内存实现。
      { provide: RouterHistory, useFactory: () => ({ history: browserHistory() }) },
      ScopeOpenersDefault,
      RouterDefault,
    ],
    features,
  )(),
];
