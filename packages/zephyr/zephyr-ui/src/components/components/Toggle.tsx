// 可选中胶囊（chip）：按一下切换按下 / 抬起，`label` 必填（既是可见文本也是无障碍名）。
// 状态、点击与 `aria-pressed` 由 `@ui-sdk/react/toggle` 绑定（根是 `button`，`pressed` 由调用方持有）。
// 视觉吃上游 `ui-primitives` 最接近的胶囊 `Pill.module.css`（24px 高、胶囊圆角 + corner-shape: round、
// 12/18、layer-2 底、按下档的 ghost-active 底与内描边）；差异只在 `Toggle.extra.module.css`：
// ui-sdk 把「按下」落成 `data-pressed` 属性（上游用 `.active` 类）。映射见 `style-map.ts`。
// 组形式（上游 `toggleGroup` 的 roving tabindex）本包还没封装：多个 Toggle 直接摆在一起就是多个独立按钮。

import type { ReactNode } from "react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/Pill.module.css";
import { Toggle as UiToggle } from "@ui-sdk/react/toggle";
import { classes } from "../classes.ts";
import extraCss from "./Toggle.extra.module.css";

export interface ToggleProps {
  /** 是否按下；控件完全受控。 */
  pressed: boolean;
  /** 点击请求的下一个状态。 */
  onChange: (next: boolean) => void;
  /** 可见文本 + 无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个可选中胶囊。
 * @param props - 按下状态、回调与文案。
 * @returns 胶囊按钮。
 */
export function Toggle({
  pressed,
  onChange,
  label,
  disabled = false,
  className,
}: ToggleProps): ReactNode {
  return (
    <UiToggle
      pressed={pressed}
      onPressedChange={(next) => {
        onChange(next);
      }}
      disabled={disabled}
      data-role="toggle"
      className={classes(uiCss.pill, uiCss.interactive, extraCss.pill, className)}
    >
      {label}
    </UiToggle>
  );
}
