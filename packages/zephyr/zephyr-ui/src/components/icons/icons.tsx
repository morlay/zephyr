// 产品图标：主题在文档里维护一套 `<symbol id="dsw-icon-<glyph>-<weight>">` 精灵，图标组件只引用那条符号
// （`<use href>`），所以主题能换画法、颜色跟着 `currentColor` 走、几何不用抄进本包。
// 符号名与默认尺寸照上游 `ui-primitives` 的 icons 模块（同一个主题精灵认的就是这套名字）。

import type { ReactNode } from "react";

/** 每个产品图标共用的 props。 */
export interface IconProps {
  /** 渲染边长（CSS px）；描边宽度按 Regular / Medium 档不跟着缩。 */
  size?: number | undefined;
  /** 摆放用的额外类；颜色跟 `currentColor` 走。 */
  className?: string | undefined;
}

/**
 * 一个字形只画一次：符号 id（含档位）与默认尺寸在工厂里定，组件只把 `size` 铺到 svg 上。
 * @param glyph - 字形名（与主题精灵同一个）。
 * @param defaultSize - 默认边长（CSS px）。
 * @param weight - 描边档位（`regular` 一像素 / `medium` 1.3 像素，符号名后缀）。
 * @returns 图标组件。
 */
function productIcon(
  glyph: string,
  defaultSize: number,
  weight: "regular" | "medium" = "regular",
): (props: IconProps) => ReactNode {
  const id = `dsw-icon-${glyph}-${weight}`;
  return function Icon({ size = defaultSize, className }: IconProps): ReactNode {
    return (
      <svg width={size} height={size} className={className} data-icon={id} aria-hidden="true">
        <use href={`#${id}`} />
      </svg>
    );
  };
}

/** Archive：归档（对话管理页的 nav 图标，默认 20px）。 */
export const IconArchiveOutlineRegular = productIcon("archive-outline", 20);

/** AgentPreset：模式 / 预设座位上的那个图标。 */
export const IconAgentPresetOutlineRegular = productIcon("agent-preset-outline", 16);

/** Check：菜单里当前选中的那一行尾部的勾。 */
export const IconCheckOutlineRegular = productIcon("check-outline", 16);

/** ChevronDown：可展开座位的尾箭头（默认 14px）。 */
export const IconChevronDownOutlineRegular = productIcon("chevron-down-outline", 14);

/** ChevronLeft：分页的上一页、往左的步进（默认 14px）。 */
export const IconChevronLeftOutlineRegular = productIcon("chevron-left-outline", 14);

/** ChevronRight：分页的下一页、往右的步进（默认 14px）。 */
export const IconChevronRightOutlineRegular = productIcon("chevron-right-outline", 14);

/** Close：关闭 / 清空那一类动作。 */
export const IconCloseOutlineRegular = productIcon("close-outline", 16);

/** Edit：编辑动作。 */
export const IconEditOutlineRegular = productIcon("edit-outline", 16);

/** Eye：密码输入里「显示密码」那一态的切换按钮。 */
export const IconEyeOutlineRegular = productIcon("eye-outline", 16);

/** EyeOff：密码输入里「隐藏密码」那一态的切换按钮。 */
export const IconEyeOffOutlineRegular = productIcon("eye-off-outline", 16);

/** Refresh：重试 / 刷新动作。 */
export const IconRefreshOutlineRegular = productIcon("refresh-outline", 16);

/** Search：搜索框与搜索动作。 */
export const IconSearchOutlineRegular = productIcon("search-outline", 16);

/** Settings：设置入口的齿轮（`medium` 档，与上游 `IconSettingsOutlineMedium` 同一个符号、默认 16px）。 */
export const IconSettingsOutlineMedium = productIcon("settings-outline", 16, "medium");

/** Upload：文件输入的拖放区与选择按钮（默认 16px）。 */
export const IconUploadOutlineRegular = productIcon("upload-outline", 16);

/** Warning：警告档的弹窗标题图标。 */
export const IconWarningOutlineRegular = productIcon("warning-outline", 16);
