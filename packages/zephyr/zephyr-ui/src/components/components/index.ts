// 公共 UI 组件：行为来自 `@ui-sdk/core`（经 `@ui-sdk/react` 绑定），渲染是 `@ui-sdk/react` 的 unstyled parts
// + 本包的 CSS Modules（token 只引 `--dsw-*`）；对外的 props 形状保持不变，业务调用点不用改写法。

export { Button, type ButtonProps, type ButtonTone } from "./Button.tsx";
export {
  ChoiceGroup,
  type ChoiceCustom,
  type ChoiceGroupProps,
  type ChoiceOption,
} from "./ChoiceGroup.tsx";
export { EmptyState, type EmptyStateProps } from "./EmptyState.tsx";
export { Fieldset, type FieldsetProps } from "./Fieldset.tsx";
export { IconButton, type IconButtonProps } from "./IconButton.tsx";
export { Input, type InputProps } from "./Input.tsx";
export { ListRowButton, type ListRowButtonProps, type ListRowVariant } from "./ListRowButton.tsx";
export { ListRow, type ListRowProps } from "./ListRow.tsx";
export { ListGroup, type ListGroupProps } from "./ListGroup.tsx";
export {
  Menu,
  MenuItemButton,
  type MenuEntry,
  type MenuItem,
  type MenuItemButtonProps,
  type MenuLabel,
  type MenuProps,
  type MenuSeparator,
} from "./Menu.tsx";
export { Modal } from "./Modal.tsx";
export { MultilineField, type MultilineFieldProps } from "./MultilineField.tsx";
export { SeatButton, type SeatButtonProps } from "./SeatButton.tsx";
export {
  SegmentedControl,
  type SegmentedControlOption,
  type SegmentedControlProps,
} from "./SegmentedControl.tsx";
export { Spinner, type SpinnerProps } from "./Spinner.tsx";
export { StateDot, type StateDotProps, type StateDotState } from "./StateDot.tsx";
export { Switch, type SwitchProps } from "./Switch.tsx";
export { Tabs, TabsPanel, type TabsOption, type TabsPanelProps, type TabsProps } from "./Tabs.tsx";
export { Tag, type TagProps, type TagTone } from "./Tag.tsx";
export { Toast, type ToastAction, type ToastProps } from "./Toast.tsx";
export { Tooltip, type TooltipProps, type TooltipSide } from "./Tooltip.tsx";
export { VisuallyHidden, type VisuallyHiddenProps } from "./VisuallyHidden.tsx";
