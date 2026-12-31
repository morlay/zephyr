// 渲染层 + 行为：开关的 `data-role`、无障碍名、状态切换与禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { switchRecipe, switchThumbRecipe } from "../Switch.css.ts";
import { Switch } from "../Switch.tsx";

describe("开关渲染层", () => {
  test("画 role=switch：名字走 label，状态走 aria-checked，带 data-role 与 recipe 的 checked 档类", () => {
    render(<Switch checked={false} label="工作区指令" onChange={() => {}} />);
    const control = screen.getByRole("switch", { name: "工作区指令" });
    expect(control.getAttribute("data-role")).toBe("switch");
    expect(control.getAttribute("aria-checked")).toBe("false");
    expect(control.className).toContain(switchRecipe.classNames.base);
    const thumb = control.querySelector("[data-slot='switch-thumb']");
    expect(thumb?.className).toContain(switchThumbRecipe.classNames.base);
    // 关着时不挂 checked 档的类（滑块不位移）。
    expect(thumb?.className).not.toContain(
      switchThumbRecipe.classNames.variants.checked.true ?? "check-true",
    );
  });

  test("点击请求下一个状态（只回调，不改自己）", () => {
    const seen: boolean[] = [];
    render(
      <Switch
        checked={false}
        label="工作区指令"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("switch", { name: "工作区指令" }));
    expect(seen).toEqual([true]);
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  test("禁用：原生 disabled、点不动；title 与 describedBy 落到控件上", () => {
    let calls = 0;
    render(
      <>
        <span id="why">锁死了</span>
        <Switch
          checked
          disabled
          label="工作区指令"
          title="当前部署锁死了这个开关"
          describedBy="why"
          onChange={() => {
            calls += 1;
          }}
        />
      </>,
    );
    const control = screen.getByRole<HTMLButtonElement>("switch", { name: "工作区指令" });
    expect(control.disabled).toBe(true);
    expect(control.getAttribute("aria-checked")).toBe("true");
    expect(control.getAttribute("title")).toBe("当前部署锁死了这个开关");
    expect(control.getAttribute("aria-describedby")).toBe("why");
    fireEvent.click(control);
    expect(calls).toBe(0);
  });
});
