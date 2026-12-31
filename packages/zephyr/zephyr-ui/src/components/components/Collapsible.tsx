// 可折叠块：一行触发器 + 一个折叠体（比 Accordion 少一层条目）。
// 开合、`aria-expanded` / `aria-controls` 与折叠体的 `hidden` 都由 `@ui-sdk/react/collapsible` 绑定；
// `open` 由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名件）：与同批 `Accordion` 同一档行头（40px 起高、radius-md、
// hover 底、展开时 chevron 换向），折叠体 13/20 三级字色。

import type { ReactNode } from "react";
import {
  Collapsible as UiCollapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/react/collapsible";
import { classes } from "../classes.ts";
import { ChevronDown } from "../icons/icons.tsx";
import {
  collapsibleChevronOpenStyle,
  collapsibleChevronStyle,
  collapsibleRecipe,
  collapsibleTitleStyle,
} from "./Collapsible.css.ts";

export interface CollapsibleProps {
  /** 是否展开；控件完全受控。 */
  open: boolean;
  /** 请求的开合状态。 */
  onOpenChange: (next: boolean) => void;
  /** 触发器上的文案（本地化，由渲染点给；也是触发器的无障碍名）。 */
  trigger: string;
  /** 折叠体内容。 */
  children: ReactNode;
  /** 是否拒绝开合（触发器仍可聚焦）。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个可折叠块。
 * @param props - 开合状态、回调、触发文案与折叠体内容。
 * @returns 触发器与（展开时的）折叠体。
 */
export function Collapsible({
  open,
  onOpenChange,
  trigger,
  children,
  disabled = false,
  className,
}: CollapsibleProps): ReactNode {
  return (
    <UiCollapsible
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
      }}
      disabled={disabled}
      data-role="collapsible"
      className={(state) => classes(collapsibleRecipe(state).root, className)}
    >
      <CollapsibleTrigger
        data-role="collapsible-trigger"
        className={(state) => classes(collapsibleRecipe(state).trigger)}
      >
        <span className={collapsibleTitleStyle}>{trigger}</span>
        <ChevronDown
          size={14}
          strokeWidth={1.5}
          aria-hidden="true"
          className={classes(
            collapsibleChevronStyle,
            open ? collapsibleChevronOpenStyle : undefined,
          )}
        />
      </CollapsibleTrigger>
      <CollapsiblePanel
        data-role="collapsible-panel"
        className={(state) => classes(collapsibleRecipe(state).panel)}
      >
        {children}
      </CollapsiblePanel>
    </UiCollapsible>
  );
}
