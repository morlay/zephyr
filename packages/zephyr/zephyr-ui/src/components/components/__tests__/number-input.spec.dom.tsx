// 渲染层 + 行为：数字输入的 `data-role`、无障碍名、步进、边界与禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { NumberInput } from "../NumberInput.tsx";

describe("数字输入渲染层", () => {
  test("输入框与两个步进按钮都在，名字各自走无障碍名", () => {
    const { container } = render(
      <NumberInput
        value={2}
        label="重试次数"
        incrementLabel="加一档"
        decrementLabel="减一档"
        onChange={() => {}}
      />,
    );
    expect(container.querySelector("[data-role='number-input']")).toBeTruthy();
    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "重试次数" });
    expect(input.value).toBe("2");
    expect(input.getAttribute("data-slot")).toBe("number-input-control");
    expect(screen.getByRole("button", { name: "加一档" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "减一档" })).toBeTruthy();
  });

  test("步进按钮请求下一个值（只回调，不改自己）", () => {
    const seen: (number | null)[] = [];
    render(
      <NumberInput
        value={2}
        label="重试次数"
        incrementLabel="加一档"
        decrementLabel="减一档"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "加一档" }));
    fireEvent.click(screen.getByRole("button", { name: "减一档" }));
    expect(seen).toEqual([3, 1]);
  });

  test("到上界：加一档按钮不可按（aria-disabled + disabled）", () => {
    render(
      <NumberInput
        value={5}
        min={0}
        max={5}
        label="重试次数"
        incrementLabel="加一档"
        decrementLabel="减一档"
        onChange={() => {}}
      />,
    );
    const increment = screen.getByRole("button", { name: "加一档" });
    expect(increment.getAttribute("aria-disabled")).toBe("true");
    expect(increment.hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "减一档" }).hasAttribute("disabled")).toBe(false);
  });

  test("禁用：根落 data-disabled，输入框与两个按钮都 disabled", () => {
    const { container } = render(
      <NumberInput
        value={2}
        disabled
        label="重试次数"
        incrementLabel="加一档"
        decrementLabel="减一档"
        onChange={() => {}}
      />,
    );
    expect(
      container.querySelector("[data-role='number-input']")?.getAttribute("data-disabled"),
    ).toBe("");
    expect(screen.getByRole("textbox", { name: "重试次数" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "加一档" }).hasAttribute("disabled")).toBe(true);
  });
});
