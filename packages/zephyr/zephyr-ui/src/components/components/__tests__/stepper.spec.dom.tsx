// 渲染层 + 行为：步骤条的 `data-role`、无障碍名、当前步与上一步 / 下一步。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Stepper, type StepperStep } from "../Stepper.tsx";

const STEPS: readonly StepperStep[] = [
  { value: "address", title: "地址", description: "收货地", content: <span>地址表单</span> },
  { value: "payment", title: "支付", content: <span>支付表单</span> },
];

describe("步骤条渲染层", () => {
  test("根：无障碍名 + data-role=stepper；每步一个 data-role=stepper-item 与触发器", () => {
    render(
      <Stepper
        label="结账"
        steps={STEPS}
        value="address"
        onValueChange={() => {}}
        previousLabel="上一步"
        nextLabel="下一步"
      />,
    );
    const root = screen.getByRole("group", { name: "结账" });
    expect(root.getAttribute("data-role")).toBe("stepper");
    expect(document.querySelectorAll("[data-role='stepper-item']").length).toBe(2);
    const current = document.querySelector("[data-role='stepper-item'][data-value='address']");
    expect(current?.hasAttribute("data-current")).toBe(true);
  });

  test("只渲染当前步的面板；下一步与上一步各带文案", () => {
    render(
      <Stepper
        label="结账"
        steps={STEPS}
        value="address"
        onValueChange={() => {}}
        previousLabel="上一步"
        nextLabel="下一步"
      />,
    );
    expect(screen.getByText("地址表单")).toBeTruthy();
    expect(screen.queryByText("支付表单")).toBeNull();
    expect(screen.getByRole("button", { name: "上一步" }).getAttribute("aria-disabled")).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "下一步" })).toBeTruthy();
  });

  test("点下一步走 onValueChange（受控：只回调，不改自己）", () => {
    const seen: (string | null)[] = [];
    render(
      <Stepper
        label="结账"
        steps={STEPS}
        value="address"
        onValueChange={(next) => {
          seen.push(next);
        }}
        previousLabel="上一步"
        nextLabel="下一步"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    expect(seen).toEqual(["payment"]);
    expect(screen.getByText("地址表单")).toBeTruthy();
  });

  test("点步骤也能跳（非 linear 时后面的步可点）", () => {
    const seen: (string | null)[] = [];
    render(
      <Stepper
        label="结账"
        steps={STEPS}
        value="address"
        onValueChange={(next) => {
          seen.push(next);
        }}
        previousLabel="上一步"
        nextLabel="下一步"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /支付/u }));
    expect(seen).toEqual(["payment"]);
  });
});
