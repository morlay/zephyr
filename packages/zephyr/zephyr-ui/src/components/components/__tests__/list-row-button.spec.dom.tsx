// 渲染层 + 行为：列表行控件的 data-role / data-variant、三槽、点击与键盘触发、禁用态。

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { listRowButtonRecipe } from "../ListRowButton.css.ts";
import { ListRowButton } from "../ListRowButton.tsx";

/** 断言 `actual` 带着 recipe 输出的每个类名（recipe 返回空格分隔的类名串）。 */
function expectRecipeClasses(actual: string, expected: string): void {
  for (const name of expected.split(" ").filter((entry) => entry !== "")) {
    expect(actual).toContain(name);
  }
}

describe("列表行控件渲染层", () => {
  test("画整行按钮：data-role / data-variant、行首图标与行尾副文案、类名", () => {
    render(
      <ListRowButton icon={<span data-testid="glyph" />} meta="3 分钟前">
        子智能体甲
      </ListRowButton>,
    );
    const row = screen.getByRole("button", { name: "子智能体甲 3 分钟前" });
    expect(row.getAttribute("data-role")).toBe("row-button");
    expect(row.getAttribute("data-variant")).toBe("card");
    expect(row.getAttribute("type")).toBe("button");
    // 外观归 `ListRowButton.css.ts` 的 recipe（设计变体 `variant` 两档）：这里只认带上了对应那档的类。
    expectRecipeClasses(row.className, listRowButtonRecipe({ variant: "card" }));
    expect(row.className).not.toContain(listRowButtonRecipe({ variant: "panel" }));
    expect(row.querySelector("[data-testid='glyph']")).toBeTruthy();
  });

  test("panel 档带面板行类，行首图形不写业务蓝的那一档也照常挂上", () => {
    render(
      <ListRowButton variant="panel" icon={<span data-testid="glyph" />}>
        轨迹
      </ListRowButton>,
    );
    const row = screen.getByRole("button", { name: "轨迹" });
    expect(row.getAttribute("data-variant")).toBe("panel");
    expectRecipeClasses(row.className, listRowButtonRecipe({ variant: "panel" }));
    expect(row.className).not.toContain(listRowButtonRecipe({ variant: "card" }));
  });

  test("点击触发 onClick；禁用时不触发（原生 disabled），focusableWhenDisabled 时改落 aria-disabled", () => {
    let calls = 0;
    const { rerender } = render(
      <ListRowButton
        onClick={() => {
          calls += 1;
        }}
      >
        子智能体乙
      </ListRowButton>,
    );
    fireEvent.click(screen.getByRole("button", { name: "子智能体乙" }));
    expect(calls).toBe(1);

    rerender(
      <ListRowButton
        disabled
        onClick={() => {
          calls += 1;
        }}
      >
        子智能体乙
      </ListRowButton>,
    );
    const row = screen.getByRole<HTMLButtonElement>("button", { name: "子智能体乙" });
    expect(row.disabled).toBe(true);
    expect(row.getAttribute("aria-disabled")).toBeNull();
    expect(row.getAttribute("data-disabled")).toBe("");
    fireEvent.click(row);
    expect(calls).toBe(1);

    // 禁用的行要留在焦点顺序里时（`@ui-sdk/core` 的 focusableWhenDisabled），落成 aria-disabled 而不是原生 disabled。
    rerender(
      <ListRowButton
        disabled
        focusableWhenDisabled
        onClick={() => {
          calls += 1;
        }}
      >
        子智能体乙
      </ListRowButton>,
    );
    const held = screen.getByRole<HTMLButtonElement>("button", { name: "子智能体乙" });
    expect(held.getAttribute("aria-disabled")).toBe("true");
    expect(held.getAttribute("data-disabled")).toBe("");
    expect(held.disabled).toBe(false);
    fireEvent.click(held);
    expect(calls).toBe(1);
  });

  test("键盘触发：行按钮可聚焦，Enter 兑成 click 走同一个按下意图", async () => {
    let calls = 0;
    render(
      <ListRowButton
        onClick={() => {
          calls += 1;
        }}
      >
        子智能体丙
      </ListRowButton>,
    );
    const row = screen.getByRole("button", { name: "子智能体丙" });
    row.focus();
    expect(document.activeElement).toBe(row);
    fireEvent.keyDown(row, { key: "Enter" });
    await act(async () => {
      fireEvent.click(row, { detail: 0 });
      fireEvent.keyUp(row, { key: "Enter" });
    });
    expect(calls).toBe(1);
  });
});
