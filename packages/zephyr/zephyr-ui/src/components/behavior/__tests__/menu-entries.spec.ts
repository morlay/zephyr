// 行为层（node）：菜单条目落成行（数据行 / 分隔线 / 分组标题、选中与禁用）。不碰 DOM、不碰 React。

import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { menuRowsOf, type MenuEntryData } from "../menu-entries.ts";

const ENTRIES: readonly MenuEntryData<string>[] = [
  { id: "a", label: "保存为默认" },
  { id: "b", label: "另存为", disabled: true },
  { type: "separator", id: "sep" },
  { type: "label", id: "group", text: "更多" },
  { id: "c", label: "删除", danger: true },
];

describe("菜单条目落成行", () => {
  test("数据行带上禁用 / 破坏性档，未给选中时没有选中行", () => {
    expect(menuRowsOf(ENTRIES)).toEqual([
      {
        kind: "item",
        id: "a",
        label: "保存为默认",
        disabled: false,
        danger: false,
        selected: false,
      },
      { kind: "item", id: "b", label: "另存为", disabled: true, danger: false, selected: false },
      { kind: "separator", id: "sep" },
      { kind: "label", id: "group", text: "更多" },
      { kind: "item", id: "c", label: "删除", disabled: false, danger: true, selected: false },
    ]);
  });

  test("selectedId 只标中那一条；顺序与条目一致", () => {
    const rows = menuRowsOf(ENTRIES, "c");
    expect(rows.map((row) => (row.kind === "item" ? row.selected : null))).toEqual([
      false,
      false,
      null,
      null,
      true,
    ]);
    expect(rows.map((row) => row.id)).toEqual(["a", "b", "sep", "group", "c"]);
  });

  test("空清单落成空行；selectedId 对不上任何一行时没有选中行", () => {
    expect(menuRowsOf([])).toEqual([]);
    expect(
      menuRowsOf(ENTRIES, "missing").every((row) => row.kind !== "item" || !row.selected),
    ).toBe(true);
  });
});
