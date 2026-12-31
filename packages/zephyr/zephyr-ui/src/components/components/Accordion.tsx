// 折叠面板组：一组可展开的条目（标题行 + 折叠体），一次展开一个或任意多个。
// 展开集合、点击、方向键走位、`aria-expanded` / `aria-controls` 与折叠体的 `hidden` 都由
// `@ui-sdk/react/accordion` 绑定；本包的 `value` 是展开项的 value 数组（受控）。
// 视觉自写（上游 `ui-primitives` 没有同名件）：行头照上游 `DisclosureRow.module.css` 的折叠指示
// （悬停换 chevron、标题 13/24）与本包 `RadioGroup` 的 40px 行，行间分隔照本包 `Separator` 的
// 0.5px `--dsw-alias-border-l2`，折叠体 13/20 三级字色。

import type { ReactNode } from "react";
import {
  Accordion as UiAccordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@ui-sdk/react/accordion";
import { classes } from "../classes.ts";
import { ChevronDown } from "../icons/icons.tsx";
import {
  accordionChevronOpenStyle,
  accordionChevronStyle,
  accordionRecipe,
  accordionTitleStyle,
} from "./Accordion.css.ts";

/** `Accordion` 的一项。 */
export interface AccordionItemData {
  /** 这一项的稳定值（展开集合里存的就是它）。 */
  value: string;
  /** 行头文案（本地化，由渲染点给）。 */
  title: string;
  /** 折叠体内容。 */
  content: ReactNode;
  /** 这一项是否拒绝展开。 */
  disabled?: boolean | undefined;
}

export interface AccordionProps {
  /** 当前展开的项（受控；`multiple` 为假时至多一个）。 */
  value: readonly string[];
  /** 请求的展开集合。 */
  onChange: (next: readonly string[]) => void;
  /** 按显示顺序排的条目。 */
  items: readonly AccordionItemData[];
  /** 是否允许同时展开多个。 */
  multiple?: boolean;
  /** 只剩一项展开时是否允许收起。 */
  collapsible?: boolean;
  /** 是否整组锁死（行头仍在 tab 序里）。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一组折叠面板。
 * @param props - 展开集合、回调与条目清单。
 * @returns 折叠面板组。
 */
export function Accordion({
  value,
  onChange,
  items,
  multiple = false,
  collapsible = true,
  disabled = false,
  className,
}: AccordionProps): ReactNode {
  return (
    <UiAccordion
      value={[...value]}
      onValueChange={(next) => {
        onChange(next);
      }}
      multiple={multiple}
      collapsible={collapsible}
      disabled={disabled}
      data-role="accordion"
      className={classes(accordionRecipe().root, className)}
    >
      {items.map((item) => (
        <AccordionItem
          key={item.value}
          value={item.value}
          disabled={item.disabled === true}
          data-role="accordion-item"
          data-value={item.value}
          className={classes(accordionRecipe().item)}
        >
          <AccordionHeader className={classes(accordionRecipe().header)}>
            <AccordionTrigger
              data-role="accordion-trigger"
              className={(state) => classes(accordionRecipe(state).trigger)}
            >
              <span className={accordionTitleStyle}>{item.title}</span>
              <ChevronDown
                size={14}
                strokeWidth={1.5}
                aria-hidden="true"
                className={classes(
                  accordionChevronStyle,
                  value.includes(item.value) ? accordionChevronOpenStyle : undefined,
                )}
              />
            </AccordionTrigger>
          </AccordionHeader>
          <AccordionPanel data-role="accordion-panel" className={classes(accordionRecipe().panel)}>
            {item.content}
          </AccordionPanel>
        </AccordionItem>
      ))}
    </UiAccordion>
  );
}
