// 渲染层 + 行为：顶部横幅的 `data-role` / `role=alert`、图标与色调、内联动作与淡出后的回调。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { vi } from "vitest";
import { Toast } from "../Toast.tsx";

describe("顶部横幅渲染层", () => {
  test("渲染文案：role=alert + data-role=toast，缺省不带图标", () => {
    render(<Toast text="操作失败" onDone={() => {}} />);
    const banner = screen.getByRole("alert");
    expect(banner.getAttribute("data-role")).toBe("toast");
    expect(banner.textContent).toBe("操作失败");
    expect(banner.querySelector("svg")).toBeNull();
  });

  test("tone=success 带成功勾图标", () => {
    render(<Toast text="好了" tone="success" onDone={() => {}} />);
    const icon = screen.getByRole("alert").querySelector("svg[data-icon='lucide-check']");
    expect(icon, "成功档渲出 lucide 的 Check").not.toBeNull();
    expect(icon?.getAttribute("aria-hidden"), "装饰性图标对无障碍隐藏").toBe("true");
  });

  test("内联动作：点击走 onClick", () => {
    let clicks = 0;
    render(
      <Toast
        text="已删除"
        actions={[
          {
            label: "撤销",
            prefix: "或",
            onClick: () => {
              clicks += 1;
            },
          },
        ]}
        onDone={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "撤销" }));
    expect(clicks).toBe(1);
  });

  test("淡出后调 onDone（holdMs + 淡出时长）", () => {
    vi.useFakeTimers();
    try {
      let done = 0;
      render(
        <Toast
          text="好了"
          holdMs={10}
          onDone={() => {
            done += 1;
          }}
        />,
      );
      vi.advanceTimersByTime(1009);
      expect(done).toBe(0);
      vi.advanceTimersByTime(2);
      expect(done).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
