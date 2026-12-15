// 菜单数据行的行为：条目（行 / 分隔线 / 分组标题）落成什么行、哪一行被选中、哪一行点不动。
// 纯函数，不碰 DOM、不碰 React——行里画什么（`label` 的节点）由调用方给，这里只认它的形状。

/** 一条数据行。 */
export interface MenuItemData<Label> {
  id: string;
  label: Label;
  /** 行尾的第二行说明（如会话模式的描述）：给了就落成两行（名称 + 说明），说明折行不截断。 */
  description?: Label | undefined;
  /** 点不动（仍然可聚焦，理由由调用方在文案里说）。 */
  disabled?: boolean;
  /** 破坏性动作（错误色 + 错误色悬停底）。 */
  danger?: boolean;
}

/** 行与行之间的一条细线。 */
export interface MenuSeparatorData {
  type: "separator";
  id: string;
}

/** 一组行上面的小标题（不可选、不可聚焦）。 */
export interface MenuLabelData {
  type: "label";
  id: string;
  text: string;
}

/** 一条菜单条目：数据行、分隔线或分组标题。 */
export type MenuEntryData<Label> = MenuItemData<Label> | MenuSeparatorData | MenuLabelData;

/** 落成 DOM 的一行：数据行带上「是不是当前选中」「点不点得动」「是不是破坏性动作」。 */
export type MenuRow<Label> =
  | {
      readonly kind: "item";
      readonly id: string;
      readonly label: Label;
      readonly description: Label | undefined;
      readonly disabled: boolean;
      readonly danger: boolean;
      readonly selected: boolean;
    }
  | { readonly kind: "separator"; readonly id: string }
  | { readonly kind: "label"; readonly id: string; readonly text: string };

/**
 * 把菜单条目落成按显示顺序排列的行。
 * @param entries - 菜单条目（数据行 / 分隔线 / 分组标题）。
 * @param selectedId - 当前选中的那一行；缺省没有选中行。
 * @returns 按显示顺序排列的行。
 */
export function menuRowsOf<Label>(
  entries: readonly MenuEntryData<Label>[],
  selectedId?: string,
): readonly MenuRow<Label>[] {
  return entries.map((entry): MenuRow<Label> => {
    if (!("type" in entry)) {
      return {
        kind: "item",
        id: entry.id,
        label: entry.label,
        description: entry.description,
        disabled: entry.disabled === true,
        danger: entry.danger === true,
        selected: selectedId !== undefined && entry.id === selectedId,
      };
    }
    if (entry.type === "separator") return { kind: "separator", id: entry.id };
    return { kind: "label", id: entry.id, text: entry.text };
  });
}
