// 渲染层 + 行为：勾选框的 `data-role`、无障碍名、选中 / 不确定态与禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Checkbox } from "../Checkbox.tsx";

describe("勾选框渲染层", () => {
  test("画 role=checkbox：名字走 label，状态走 aria-checked，指示器带 data-unchecked", () => {
    render(<Checkbox checked={false} label="记住我" onChange={() => {}} />);
    const control = screen.getByRole("checkbox", { name: "记住我" });
    expect(control.getAttribute("data-role")).toBe("checkbox");
    expect(control.getAttribute("aria-checked")).toBe("false");
    const indicator = control.querySelector("[data-slot='checkbox-indicator']");
    expect(indicator).toBeTruthy();
    expect(indicator?.getAttribute("data-unchecked")).toBe("");
  });

  test("选中：aria-checked 与指示器的 data-checked 一起亮", () => {
    render(<Checkbox checked label="记住我" onChange={() => {}} />);
    const control = screen.getByRole("checkbox", { name: "记住我" });
    expect(control.getAttribute("aria-checked")).toBe("true");
    expect(
      control.querySelector("[data-slot='checkbox-indicator']")?.getAttribute("data-checked"),
    ).toBe("");
  });

  test("点击请求下一个状态（只回调，不改自己）", () => {
    const seen: boolean[] = [];
    render(
      <Checkbox
        checked={false}
        label="记住我"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "记住我" }));
    expect(seen).toEqual([true]);
    expect(screen.getByRole("checkbox", { name: "记住我" }).getAttribute("aria-checked")).toBe(
      "false",
    );
  });

  test("不确定态：读屏念 mixed，指示器带 data-indeterminate，按下变勾选", () => {
    const seen: boolean[] = [];
    render(
      <Checkbox
        checked={false}
        indeterminate
        label="全选"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const control = screen.getByRole("checkbox", { name: "全选" });
    expect(control.getAttribute("aria-checked")).toBe("mixed");
    expect(
      control.querySelector("[data-slot='checkbox-indicator']")?.getAttribute("data-indeterminate"),
    ).toBe("");
    fireEvent.click(control);
    expect(seen).toEqual([true]);
  });

  test("禁用：原生 disabled、data-disabled、点不动", () => {
    let calls = 0;
    render(
      <Checkbox
        checked
        disabled
        label="锁死的勾选"
        onChange={() => {
          calls += 1;
        }}
      />,
    );
    const control = screen.getByRole<HTMLButtonElement>("checkbox", { name: "锁死的勾选" });
    expect(control.disabled).toBe(true);
    expect(control.getAttribute("data-disabled")).toBe("");
    fireEvent.click(control);
    expect(calls).toBe(0);
  });
});
