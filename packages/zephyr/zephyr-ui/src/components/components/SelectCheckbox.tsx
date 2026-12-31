// 全选复选框：列表头（`ListHeader` 的 `select` 槽）那一格「全选本页」。
//
// 包一层 `Checkbox`（`indeterminate` 由它支持）：外壳给身份位（`data-role="select-checkbox"`），
// 并把它的布尔回调收成无参的 `onChange`（切换意图——翻到哪边由调用方按当前 `checked` 决定）。
// 为什么住这里（与 `Checkbox` 同目录）而不是 `src/ui/components/`：它要包 `Checkbox`，而面边界不许
// `src/ui/` 相对引 `src/components/`（`cross-face-needs-package-name`）；不画自有样式（纯组合），
// 所以也没有自己的 `.css.ts`。

import type { ReactNode } from "react";
import { Checkbox } from "./Checkbox.tsx";

/** 全选复选框的 props。 */
export interface SelectCheckboxProps {
  /** 可见文本 + 无障碍名（本地化，如「全选本页」）。 */
  label: string;
  /** 本页全选。 */
  checked: boolean;
  /** 部分选中（本页有选中但不是全选）：落不确定态。 */
  indeterminate?: boolean;
  /** 点了一下（切换意图，不带目标值）。 */
  onChange: () => void;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 只露方框（`label` 换视觉隐藏，仍是无障碍名）——列表头里那一格只留方框、旁边由调用方写状态。 */
  hideLabel?: boolean;
}

/**
 * 画列表的全选复选框。
 * @param props - 文案、选中 / 不确定态、切换回调与禁用。
 * @returns 全选复选框元素（外层带 `data-role="select-checkbox"`）。
 */
export function SelectCheckbox({
  label,
  checked,
  indeterminate = false,
  onChange,
  disabled = false,
  hideLabel = false,
}: SelectCheckboxProps): ReactNode {
  return (
    <span data-role="select-checkbox">
      <Checkbox
        label={label}
        checked={checked}
        indeterminate={indeterminate}
        disabled={disabled}
        hideLabel={hideLabel}
        onChange={() => {
          onChange();
        }}
      />
    </span>
  );
}
