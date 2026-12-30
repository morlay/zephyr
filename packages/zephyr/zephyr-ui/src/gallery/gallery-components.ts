// 陈列清单的**唯一来源**：从组件面的 barrel 自动收集 React 组件（不手写组件名单）。
//
// 新增一件组件而没写 demo 时，页面会把它列进「未陈列」（见 `GalleryPage`），用例断言那个清单为空。
// 布局原语（`Stack` / `Row` / `Text`）同理从 `components/layouts/index.ts` 收集。
import * as components from "../components/components/index.ts";
import * as layouts from "../components/layouts/index.ts";

/**
 * 值是不是 React 认的组件（函数组件 / 类组件 / forwardRef 与 memo 的产物）。
 * @param value - 任意导出值。
 * @returns 是组件为 `true`。
 */
function isComponentLike(value: unknown): boolean {
  if (typeof value === "function") return true;
  if (typeof value !== "object" || value === null) return false;
  return typeof Reflect.get(value, "$$typeof") === "symbol";
}

/**
 * 一份 barrel 里的组件名（字母序）。
 * @param namespace - barrel 的值导出。
 * @returns 组件名清单。
 */
function componentNamesOf(namespace: Readonly<Record<string, unknown>>): readonly string[] {
  return Object.keys(namespace)
    .filter((name) => isComponentLike(namespace[name]))
    .sort((left, right) => left.localeCompare(right));
}

/**
 * `src/components/components/index.ts` 的全部组件名（自动收集）。
 * @returns 组件名清单。
 */
export function galleryComponentNames(): readonly string[] {
  return componentNamesOf(components);
}

/**
 * `src/components/layouts/index.ts` 的全部布局原语名（自动收集）。
 * @returns 布局原语名清单。
 */
export function galleryLayoutNames(): readonly string[] {
  return componentNamesOf(layouts);
}
