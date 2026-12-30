// 渲染层 + 行为：抽屉的 `data-role`、无障碍名、关闭按钮与遮罩。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Drawer } from "../Drawer.tsx";

describe("抽屉渲染层", () => {
  test("关着时只留触发器：data-role=drawer-trigger 与无障碍名", () => {
    render(
      <Drawer
        open={false}
        onOpenChange={() => {}}
        trigger="筛选"
        triggerLabel="打开筛选"
        title="筛选条件"
        closeLabel="完成"
      />,
    );
    const trigger = screen.getByRole("button", { name: "打开筛选" });
    expect(trigger.getAttribute("data-role")).toBe("drawer-trigger");
    expect(document.querySelector("[data-role='drawer']")).toBeNull();
  });

  test("打开时卡片落地：role=dialog、标题 / 说明 / 正文、data-side 给物理边", () => {
    render(
      <Drawer
        open
        onOpenChange={() => {}}
        side="left"
        title="筛选条件"
        description="按状态过滤当前列表"
        closeLabel="完成"
      >
        <span>正文：只显示未读</span>
      </Drawer>,
    );
    const content = document.querySelector("[data-role='drawer']");
    expect(content?.getAttribute("role")).toBe("dialog");
    expect(content?.getAttribute("data-side")).toBe("left");
    expect(screen.getByText("筛选条件")).toBeTruthy();
    expect(screen.getByText("按状态过滤当前列表")).toBeTruthy();
    expect(screen.getByText("正文：只显示未读")).toBeTruthy();
    expect(document.querySelector("[data-role='drawer-backdrop']")).toBeTruthy();
  });

  test("关闭按钮走 onOpenChange(false)", () => {
    const seen: boolean[] = [];
    render(
      <Drawer
        open
        onOpenChange={(next) => {
          seen.push(next);
        }}
        title="筛选条件"
        closeLabel="完成"
      />,
    );
    const close = screen.getByRole("button", { name: "完成" });
    expect(close.getAttribute("data-role")).toBe("drawer-close");
    fireEvent.click(close);
    expect(seen).toEqual([false]);
  });
});
