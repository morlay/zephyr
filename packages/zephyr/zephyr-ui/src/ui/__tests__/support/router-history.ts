// 路由行用例的地址驱动：内存 history（不再靠 `window.history` / `popstate` 驱动用例）。
//
// `RouterDefault` 只经注入的 `RouterHistory` 读地址、写地址、听地址变化：装配时把默认的浏览器那条剔掉
// （`without(RouterHistory)`）再给一条 `createMemoryHistory`，于是 push / replace / back / query / 规范化 /
// strict 全部能在单测里同步驱动，用例之间也不共享 `window` 的地址状态。
import { createMemoryHistory, type MemoryHistory } from "history";
import { without, type ProviderEntry, type ProviderFeature } from "@morlay/zephyr";
import { RouterHistory } from "@morlay/zephyr-ui/contract";
import { provideRouter } from "../../index.ts";

/**
 * 一条内存 history。
 * @param initial - 初始地址（一条，或一串——多给几条时初始落在最后一条）。
 * @returns 内存 history。
 */
export function memoryHistoryOf(initial: string | readonly string[] = "/"): MemoryHistory {
  return createMemoryHistory({
    initialEntries: typeof initial === "string" ? [initial] : [...initial],
  });
}

/**
 * 路由行的清单：地址驱动换成给定的内存 history。
 * @param history - 内存 history。
 * @param features - 行变换（`configure(...)` / `without(...)`）。
 * @returns provider 清单。
 */
export function provideMemoryRouter(
  history: MemoryHistory,
  ...features: ProviderFeature[]
): ProviderEntry[] {
  return [
    ...provideRouter(without(RouterHistory), ...features),
    { provide: RouterHistory, useValue: { history } },
  ];
}
