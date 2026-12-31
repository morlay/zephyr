// 渲染层 + 行为：警示对话框的 `data-role`、无障碍名、两个回答与危险档。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { AlertDialog } from "../AlertDialog.tsx";

describe("警示对话框渲染层", () => {
  test("触发器带 data-role=alert-dialog-trigger 与无障碍名；关着时不渲染卡片", () => {
    render(
      <AlertDialog
        open={false}
        onOpenChange={() => {}}
        trigger="删除"
        triggerLabel="删除这个文件"
        title="删除这个文件？"
        confirmLabel="删除"
        cancelLabel="取消"
      />,
    );
    const trigger = screen.getByRole("button", { name: "删除这个文件" });
    expect(trigger.getAttribute("data-role")).toBe("alert-dialog-trigger");
    expect(document.querySelector("[data-role='alert-dialog']")).toBeNull();
  });

  test("打开时卡片落地：role=alertdialog、标题（也是无障碍名）/ 说明、两个回答", () => {
    render(
      <AlertDialog
        open
        onOpenChange={() => {}}
        trigger="删除"
        title="删除这个文件？"
        description="删了就找不回来。"
        confirmLabel="删除"
        cancelLabel="取消"
        tone="danger"
      />,
    );
    const alert = screen.getByRole("alertdialog", { name: "删除这个文件？" });
    expect(alert.getAttribute("data-role")).toBe("alert-dialog");
    expect(screen.getByText("删了就找不回来。")).toBeTruthy();
    expect(document.querySelector("[data-role='alert-dialog-backdrop']")).toBeTruthy();
    // danger 档：标题前有警告图标（lucide 的 TriangleAlert）。
    const warning = alert.querySelector("svg[data-icon='lucide-triangle-exclamation-point']");
    expect(warning, "danger 档标题前是 lucide 的 TriangleAlert").not.toBeNull();
    expect(warning?.getAttribute("aria-hidden"), "装饰性图标对无障碍隐藏").toBe("true");
  });

  test("两个回答各走自己的回调，并且都请求关掉", () => {
    const seen: string[] = [];
    render(
      <AlertDialog
        open
        onOpenChange={(next) => {
          seen.push(`open:${String(next)}`);
        }}
        trigger="删除"
        title="删除这个文件？"
        confirmLabel="删除"
        cancelLabel="取消"
        onConfirm={() => {
          seen.push("confirm");
        }}
        onCancel={() => {
          seen.push("cancel");
        }}
      />,
    );
    // 触发器与确认按钮都叫「删除」，按 data-role 定位两个回答。
    const cancel = document.querySelector("[data-role='alert-dialog-cancel']");
    const confirm = document.querySelector("[data-role='alert-dialog-confirm']");
    if (!(cancel instanceof HTMLElement) || !(confirm instanceof HTMLElement)) {
      throw new Error("缺两个回答按钮");
    }
    fireEvent.click(cancel);
    fireEvent.click(confirm);
    expect(seen).toContain("cancel");
    expect(seen).toContain("confirm");
    expect(seen.filter((entry) => entry === "open:false").length).toBe(2);
  });
});
