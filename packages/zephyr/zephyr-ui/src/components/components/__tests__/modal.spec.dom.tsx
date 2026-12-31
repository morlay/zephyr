// 渲染层 + 行为：模态框的 `data-role`、role=dialog、关窗路径与关闭时不渲染。

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Modal } from "../Modal.tsx";

describe("模态框渲染层", () => {
  test("open=false 时什么都不渲染", () => {
    render(<Modal open={false} onClose={() => {}} title="删除" closeLabel="关闭" />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("打开：role=dialog + aria-modal，标题 / 说明 / 动作行都在，带 data-role", () => {
    render(
      <Modal
        open
        onClose={() => {}}
        title="删除当前模式"
        closeLabel="取消"
        description="删掉就回不来了"
        footer={<button type="button">确认删除</button>}
      />,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("data-role")).toBe("modal");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(within(dialog).getByText("删除当前模式")).toBeTruthy();
    expect(within(dialog).getByText("删掉就回不来了")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "确认删除" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "取消" })).toBeTruthy();
  });

  test("warning 档：标题前带警告图标", () => {
    render(<Modal open onClose={() => {}} tone="warning" title="清空" closeLabel="关闭" />);
    const dialog = screen.getByRole("dialog");
    const icon = dialog.querySelector("svg[data-icon='lucide-triangle-exclamation-point']");
    expect(icon, "警告档标题前是 lucide 的 TriangleAlert").not.toBeNull();
    expect(icon?.getAttribute("aria-hidden"), "装饰性图标对无障碍隐藏").toBe("true");
  });

  test("点关闭按钮走 onClose", () => {
    let closes = 0;
    render(
      <Modal
        open
        onClose={() => {
          closes += 1;
        }}
        title="删除当前模式"
        closeLabel="取消"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(closes).toBe(1);
  });

  test("Escape 走 onClose", () => {
    let closes = 0;
    render(
      <Modal
        open
        onClose={() => {
          closes += 1;
        }}
        title="删除当前模式"
        closeLabel="取消"
      />,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(closes).toBe(1);
  });

  test("正文与无头模式：headless 不画标题行，但名字仍走 aria-label", () => {
    render(
      <Modal open headless title="分享" onClose={() => {}}>
        <span>正文</span>
      </Modal>,
    );
    const dialog = screen.getByRole("dialog", { name: "分享" });
    expect(within(dialog).getByText("正文")).toBeTruthy();
    expect(within(dialog).queryByRole("heading")).toBeNull();
  });

  test("卡片与遮罩各进 top layer：内容元素带 data-slot=dialog-content，遮罩带 data-slot=dialog-backdrop", () => {
    render(<Modal open onClose={() => {}} title="删除" closeLabel="关闭" />);
    const dialog = screen.getByRole("dialog");
    // extra 的 `.dialog[data-slot]` 与 `.noBlur[data-slot]` 都靠这两个 data-slot 命中。
    expect(dialog.getAttribute("data-slot")).toBe("dialog-content");
    expect(dialog.hasAttribute("popover")).toBe(true);
    expect(document.querySelector("[data-slot='dialog-backdrop']")).toBeTruthy();
  });
});
