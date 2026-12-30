// 渲染层 + 行为：弹出卡片的 `data-role`、无障碍名、开合与关闭按钮。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Popover } from "../Popover.tsx";

describe("弹出卡片渲染层", () => {
  test("关着时只有触发按钮：data-role、无障碍名与 aria-expanded", () => {
    render(
      <Popover open={false} onOpenChange={() => {}} trigger="筛选" triggerLabel="打开筛选条件">
        <span>正文</span>
      </Popover>,
    );
    const trigger = screen.getByRole("button", { name: "打开筛选条件" });
    expect(trigger.getAttribute("data-role")).toBe("popover-trigger");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("[data-role='popover-content']")).toBeNull();
  });

  test("打开时卡片落地：data-role、标题 / 描述 / 正文与 data-slot", () => {
    render(
      <Popover
        open
        onOpenChange={() => {}}
        trigger="筛选"
        title="筛选条件"
        description="按状态过滤"
      >
        <span>正文</span>
      </Popover>,
    );
    const content = document.querySelector("[data-role='popover-content']");
    expect(content?.getAttribute("data-slot")).toBe("popover-content");
    expect(content?.getAttribute("role")).toBe("dialog");
    expect(screen.getByText("筛选条件")).toBeTruthy();
    expect(screen.getByText("按状态过滤")).toBeTruthy();
    expect(screen.getByText("正文")).toBeTruthy();
  });

  test("关闭按钮走 onOpenChange(false)；不传 closeLabel 就不画它", () => {
    const seen: boolean[] = [];
    const { unmount } = render(
      <Popover open onOpenChange={(next) => seen.push(next)} trigger="筛选" closeLabel="关闭筛选">
        <span>正文</span>
      </Popover>,
    );
    fireEvent.click(screen.getByRole("button", { name: "关闭筛选" }));
    expect(seen).toEqual([false]);
    unmount();

    render(
      <Popover open onOpenChange={() => {}} trigger="筛选">
        <span>正文</span>
      </Popover>,
    );
    expect(document.querySelector("[data-role='popover-close']")).toBeNull();
  });

  test("触发器禁用：原生 disabled + 点不动", () => {
    render(
      <Popover open={false} onOpenChange={() => {}} trigger="筛选" disabled>
        <span>正文</span>
      </Popover>,
    );
    const trigger = screen.getByRole<HTMLButtonElement>("button", { name: "筛选" });
    expect(trigger.disabled).toBe(true);
  });
});
