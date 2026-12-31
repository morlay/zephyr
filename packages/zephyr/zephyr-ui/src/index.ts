// 组件面：本包自己的公共 UI 组件（行为来自 `@ui-sdk/core`，渲染来自 `@ui-sdk/react` + 本包 CSS Modules）、
// 图标、布局原语，以及 `@ui-sdk/core` 的原语与行为的转出（`uiSdk`）。
//
// 业务包只从这里取控件：要用原语 / 行为定义自己的东西就取 `uiSdk`，但**不自己写 UI、不直接依赖 `@ui-sdk/*`**。
// 机制（slots / 主题 / 字典 / 布局服务…）在 `@morlay/zephyr-ui/ui`，令牌与契约在 `@morlay/zephyr-ui/contract`。
export * as uiSdk from "@ui-sdk/core";
export {
  relativeTime,
  type RelativeTime,
  type RelativeTimeUnit,
} from "./components/behavior/relative-time.ts";
export {
  recommendedLabelOf,
  type RecommendedLabel,
} from "./components/behavior/recommended-label.ts";
export * from "./components/components/index.ts";
export * from "./components/layouts/index.ts";
// 独立页面容器住 `src/ui/` 面（设置页壳同属那一面，面方向只允许同面互引；包根是 `-ui` 包，转出它给业务包）。
export { PageLayout, type PageLayoutProps } from "./ui/components/PageLayout.tsx";
export { ListContainer, type ListContainerProps } from "./ui/components/ListContainer.tsx";
export { ListHeader, type ListHeaderProps } from "./ui/components/ListHeader.tsx";
export { ListContent, type ListContentProps } from "./ui/components/ListContent.tsx";
export { SearchBar, type SearchBarProps } from "./ui/components/SearchBar.tsx";
export {
  FilteredTags,
  type FilteredTagItem,
  type FilteredTagsProps,
} from "./ui/components/FilteredTags.tsx";
export { Filters, type FiltersProps } from "./ui/components/Filters.tsx";
