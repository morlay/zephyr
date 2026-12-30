// 渲染层 + 行为：单选组的 `data-role`、无障碍名、选中、点击与禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { RadioGroup, type RadioGroupOption } from "../RadioGroup.tsx";

const OPTIONS: readonly RadioGroupOption[] = [
  { value: "day", label: "日" },
  { value: "week", label: "周", description: "按周汇总" },
  { value: "month", label: "月", disabled: true },
];

describe("单选组渲染层", () => {
  test("画 role=radiogroup：组名走 label，选中项走 aria-checked 与 data-checked", () => {
    render(<RadioGroup label="时间粒度" value="week" options={OPTIONS} onChange={() => {}} />);
    const group = screen.getByRole("radiogroup", { name: "时间粒度" });
    expect(group.getAttribute("data-role")).toBe("radio-group");
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect(radios[0]?.getAttribute("data-role")).toBe("radio");
    expect(radios[0]?.getAttribute("aria-checked")).toBe("false");
    expect(radios[1]?.getAttribute("aria-checked")).toBe("true");
    expect(radios[1]?.getAttribute("data-checked")).toBe("");
    expect(
      radios[1]?.querySelector("[data-slot='radio-indicator']")?.getAttribute("data-checked"),
    ).toBe("");
    expect(radios[1]?.textContent).toContain("按周汇总");
  });

  test("点击请求下一个值（只回调，不改自己）", () => {
    const seen: string[] = [];
    render(
      <RadioGroup
        label="时间粒度"
        value="week"
        options={OPTIONS}
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole<HTMLButtonElement>("radio", { name: "日" }));
    expect(seen).toEqual(["day"]);
    expect(screen.getAllByRole("radio")[1]?.getAttribute("aria-checked")).toBe("true");
  });

  test("单选项禁用：原生 disabled、点不动", () => {
    const seen: string[] = [];
    render(
      <RadioGroup
        label="时间粒度"
        value="day"
        options={OPTIONS}
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const disabled = screen.getByRole<HTMLButtonElement>("radio", { name: "月" });
    expect(disabled.disabled).toBe(true);
    fireEvent.click(disabled);
    expect(seen).toEqual([]);
  });

  test("整组禁用：落 aria-disabled 与 data-disabled，点击无回调", () => {
    const seen: string[] = [];
    render(
      <RadioGroup
        label="时间粒度"
        value="day"
        options={OPTIONS}
        disabled
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const group = screen.getByRole("radiogroup", { name: "时间粒度" });
    expect(group.getAttribute("aria-disabled")).toBe("true");
    expect(group.getAttribute("data-disabled")).toBe("");
    const first = screen.getByRole("radio", { name: "日" });
    expect(first.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(first);
    expect(seen).toEqual([]);
  });
});
