// 触发菜单：在文本里打一个触发词（`@` / `/` / `#`）列出可插入的建议，选中后替换触发段。
// 触发匹配、过滤、键盘走位与插入都由 `@ui-sdk/react/trigger-menu` 绑定（输入框是 `<textarea>`，列表是
// 挂在光标上的 popover）；建议清单交给 ui-sdk 自己渲染（不给 `TriggerMenuContent`），所以列表行用
// ui-sdk 的 `data-slot` 当样式钩子（`[data-slot="trigger-menu-content"]` 等，见 `TriggerMenu.module.css`）。
// 视觉自写（上游 `ui-primitives` 没有同名件）：输入框照上游 `Input.module.css` 的 `.wrap`（0.5px
// `--dsw-alias-border-l4` 描边、`--dsw-radius-md`、`--dsw-alias-bg-layer-1` 底、14/22），浮层材质用菜单的
// `--dsw-menu-surface-fill` / `--dsw-menu-backdrop-filter`（与 Menu / Select 同一份），行照上游
// `Menu.module.css` 的行档（34px 起高、6 8 内距、`--dsw-radius-md`、13/20、`data-highlighted` 铺 hover 底）。

import type { ReactNode } from "react";
import {
  TriggerMenu as UiTriggerMenu,
  TriggerMenuInput,
  TriggerMenuStatus,
  type TriggerDefinition,
} from "@ui-sdk/react/trigger-menu";
import { classes } from "../classes.ts";
import { triggerMenuInputRecipe, triggerMenuStatusStyle } from "./TriggerMenu.css.ts";

export interface TriggerMenuProps {
  /** 触发规则（每个触发词一份建议清单或加载器）。 */
  triggers: readonly TriggerDefinition[];
  /** 输入框的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 输入框的提示文字（本地化，由渲染点给；可省）。 */
  placeholder?: string | undefined;
  /** 输入框里的文本；控件完全受控。 */
  value: string;
  /** 请求的下一个文本。 */
  onValueChange: (next: string) => void;
  /** 输入框的行数；缺省 3。 */
  rows?: number;
  /** 摆放用的额外类（落在输入框上）。 */
  className?: string | undefined;
}

/**
 * 画一个带触发菜单的文本框。
 * @param props - 触发规则、无障碍名、提示、文本与回调。
 * @returns 输入框、读屏状态与（打开时的）建议浮层。
 */
export function TriggerMenu({
  triggers,
  label,
  placeholder,
  value,
  onValueChange,
  rows = 3,
  className,
}: TriggerMenuProps): ReactNode {
  return (
    <UiTriggerMenu triggers={[...triggers]}>
      <TriggerMenuInput
        aria-label={label}
        rows={rows}
        data-role="trigger-menu-input"
        className={(state) => classes(triggerMenuInputRecipe({ open: state.open }), className)}
        value={value}
        {...(placeholder === undefined ? {} : { placeholder })}
        onChange={(event) => {
          onValueChange(event.currentTarget.value);
        }}
      />
      <TriggerMenuStatus data-role="trigger-menu-status" className={triggerMenuStatusStyle} />
    </UiTriggerMenu>
  );
}
