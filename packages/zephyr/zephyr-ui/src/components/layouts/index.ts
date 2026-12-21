// 布局原语：业务页面只摆结构与选档，不写样式。
//
// 通用原语（`Stack` / `Row` / `Text`）住 `src/components/layouts/`；带交互的公共控件在
// `src/components/components/`，业务页面只组合原语与控件。

export { Row, type RowProps } from "./Row.tsx";
export { Stack, type StackProps } from "./Stack.tsx";
export { Text, type TextProps } from "./Text.tsx";
export type {
  LayoutAlign,
  LayoutGap,
  LayoutJustify,
  LayoutPad,
  TextSize,
  TextTone,
} from "./scales.ts";
