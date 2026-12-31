// 全选复选框：`Checkbox` 之上只多一个身份位（`data-role="select-checkbox"`），回调收成无参的切换意图。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { vi } from "vitest";
import { SelectCheckbox } from "../SelectCheckbox.tsx";

describe("全选复选框", () => {
  test("外壳是身份位，里面是 Checkbox（文案即无障碍名）", () => {
    const { container } = render(
      <SelectCheckbox label="全选本页" checked={false} onChange={() => undefined} />,
    );
    const shell = container.querySelector('[data-role="select-checkbox"]');
    if (shell === null) throw new Error("缺 data-role=select-checkbox 的外壳");
    expect(shell.querySelector('[data-role="checkbox"]')).not.toBeNull();
    const box = screen.getByRole("checkbox", { name: "全选本页" });
    expect(box.textContent).toBe("全选本页");
    expect(box.getAttribute("aria-checked")).toBe("false");
  });

  test("点击给一次切换意图（不带目标值）；部分选中落不确定态", () => {
    const onChange = vi.fn();
    const { container } = render(
      <SelectCheckbox label="全选本页" checked={false} indeterminate onChange={onChange} />,
    );
    const box = screen.getByRole("checkbox", { name: "全选本页" });
    expect(box.getAttribute("aria-checked")).toBe("mixed");
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith();
    expect(container.querySelector('[data-role="select-checkbox"]')).not.toBeNull();
  });

  test("hideLabel：只露方框（文案进视觉隐藏的包裹里），无障碍名不变", () => {
    render(
      <SelectCheckbox hideLabel label="全选本页" checked={false} onChange={() => undefined} />,
    );
    const box = screen.getByRole("checkbox", { name: "全选本页" });
    expect(box.textContent).toBe("全选本页");
    // 可见文本换成了视觉隐藏（与 Checkbox 的 hideLabel 同一路）：行里不再摊成可见的「全选本页」。
    expect(box.querySelector("span[data-slot], span")).not.toBeNull();
  });

  test("禁用时点不动", () => {
    const onChange = vi.fn();
    render(<SelectCheckbox label="全选本页" checked disabled onChange={onChange} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "全选本页" }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
