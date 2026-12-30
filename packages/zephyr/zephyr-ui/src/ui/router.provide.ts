// 路由行的装配入口：`provideRouter(...features)`。
//
// **不收地址表**：地址模式声明在座位类的 `@PageRoute(path, { slots })` 上，`SlotSeat.onInit` 装配期把它
// 登记到 `SlotRegistrar`，路由行自己从登记表建内存地址表（一份真源，不在装配面写第二份）。
//
// 清单：只读表读口（路由行装配期把建好的表填进去，座位按它反查地址）、`ScopeOpeners`（按作用域名注册的
// opener 注册表：任何行都能注入它注册自己作用域的 opener）、地址驱动（`RouterHistory`：默认浏览器那条
// `createBrowserHistory()`，测试覆盖成 `createMemoryHistory(...)`）、路由行本身，以及**清单末尾的收尾行**
// （`PageRoutesSettled`）。
//
// 装配面把 `provideRouter()` 写在**页面座位之后**。⚠️ 排在前面的 `Router` 消费方（`inject.optional(Router)`
// 的行）会把路由行提前实例化，于是排在它们之后的页面座位的 `@PageRoute` 登记**晚于** `RouterDefault.onInit`；
// 收尾行在清单最末，它在页面座位都登记完之后调 `RouterDefault.settled()`：重建表、按完整的表再驱动一次
// （那时仍未匹配才回退到 `/`），所以深链（刷新 `/notifications` 这类）不会被半张表判成未匹配。
// `provideUi()` 不含这一行——装配面显式装。
import type { History } from "history";
import { createBrowserHistory } from "history";
import {
  inject,
  Injectable,
  provide,
  type OnInit,
  type ProviderEntry,
  type ProviderFeature,
} from "@morlay/zephyr";
import { PageRouteTableRef, RouterHistory, type ProvideRouter } from "@morlay/zephyr-ui/contract";
import { RouterDefault } from "./router/router.service.ts";
import { ScopeOpenersDefault } from "./router/scope-openers.service.ts";

/** 默认地址驱动：浏览器那条 history（每条应用装配一份，见 {@link provideRouter}）。 */
function browserHistory(): History {
  return createBrowserHistory();
}

/**
 * 装配收尾行：清单末尾（页面座位都排在它前面）告诉路由行「表建全了」。
 *
 * 路由行会被 `Router` 的消费方提前实例化，它的 `onInit` 早于排在消费方之后的页面座位登记——那时建的表
 * 可能缺路由（`/@PageRoute` 还没登记），未匹配的深链会被误判回退。收尾行把「按完整的表再判一次」放到
 * 装配的末尾。它注入 `RouterDefault`（依赖边），所以排在它之后。
 */
@Injectable()
class PageRoutesSettled implements OnInit {
  private readonly router = inject(RouterDefault);

  onInit(): void {
    this.router.settled();
  }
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
      // 清单末尾：页面座位都登记完之后，让路由行按完整的表再判一次（未匹配的回退只在那时发生）。
      PageRoutesSettled,
    ],
    features,
  )(),
];
