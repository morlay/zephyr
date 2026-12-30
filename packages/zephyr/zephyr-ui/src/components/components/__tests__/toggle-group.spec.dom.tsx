// 渲染层 + 行为：可选中胶囊组的 `data-role`、无障碍名、按下集合与禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { ToggleGroup, type ToggleGroupOption } from "../ToggleGroup.tsx";

const OPTIONS: readonly ToggleGroupOption[] = [
  { value: "left", label: "左对齐" },
  { value: "center", label: "居中" },
  { value: "right", label: "右对齐", disabled: true },
];

describe("可选中胶囊组渲染层", () => {
  test("组根：role=group + 无障碍名 + data-role=toggle-group；组内项沿用 data-role=toggle", () => {
    render(<ToggleGroup label="对齐方式" options={OPTIONS} value={["left"]} onChange={() => {}} />);
    const group = screen.getByRole("group", { name: "对齐方式" });
    expect(group.getAttribute("data-role")).toBe("toggle-group");
    const items = screen.getAllByRole("button");
    expect(items.length).toBe(3);
    expect(items[0]?.getAttribute("data-role")).toBe("toggle");
  });

  test("按下集合走 aria-pressed 与 data-pressed（组决定谁按着）", () => {
    render(<ToggleGroup label="对齐方式" options={OPTIONS} value={["left"]} onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "左对齐" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "左对齐" }).getAttribute("data-pressed")).toBe("");
    expect(screen.getByRole("button", { name: "居中" }).getAttribute("aria-pressed")).toBe("false");
  });

  test("单选：点另一颗请求换成它（只回调，不改自己）", () => {
    const seen: (readonly string[])[] = [];
    render(
      <ToggleGroup
        label="对齐方式"
        options={OPTIONS}
        value={["left"]}
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "居中" }));
    expect(seen).toEqual([["center"]]);
    expect(screen.getByRole("button", { name: "左对齐" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  test("多选：再按一颗把两颗都留在集合里", () => {
    const seen: (readonly string[])[] = [];
    render(
      <ToggleGroup
        label="文本样式"
        multiple
        options={OPTIONS}
        value={["left"]}
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "居中" }));
    expect(seen).toEqual([["left", "center"]]);
  });

  test("禁用：整组与单颗都点不动（aria-disabled + data-disabled）", () => {
    let calls = 0;
    render(
      <ToggleGroup
        label="对齐方式"
        options={OPTIONS}
        value={["left"]}
        disabled
        onChange={() => {
          calls += 1;
        }}
      />,
    );
    const group = screen.getByRole("group", { name: "对齐方式" });
    expect(group.getAttribute("data-disabled")).toBe("");
    const center = screen.getByRole<HTMLButtonElement>("button", { name: "居中" });
    expect(center.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(center);
    expect(calls).toBe(0);
  });
});
