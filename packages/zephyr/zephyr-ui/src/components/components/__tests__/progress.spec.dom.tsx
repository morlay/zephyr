// 渲染层：进度条的 `data-role`、无障碍值、状态属性与不定态。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Progress } from "../Progress.tsx";

describe("进度条渲染层", () => {
  test("root 是 progressbar：无障碍名走 label，值走 aria-valuenow", () => {
    render(<Progress value={40} label="上传进度" showValue />);
    const bar = screen.getByRole("progressbar", { name: "上传进度" });
    expect(bar.getAttribute("data-role")).toBe("progress");
    expect(bar.getAttribute("data-slot")).toBe("progress");
    expect(bar.getAttribute("aria-valuenow")).toBe("40");
    expect(bar.hasAttribute("data-progressing")).toBe(true);
    expect(bar.textContent).toContain("40%");
  });

  test("到上界落 data-complete；不定态（value=null）落 data-indeterminate 且没有数值", () => {
    const { unmount } = render(<Progress value={100} label="上传进度" />);
    const bar = screen.getByRole("progressbar", { name: "上传进度" });
    expect(bar.hasAttribute("data-complete")).toBe(true);
    expect(bar.hasAttribute("data-progressing")).toBe(false);
    unmount();

    render(<Progress value={null} label="上传进度" showValue />);
    const indeterminate = screen.getByRole("progressbar", { name: "上传进度" });
    expect(indeterminate.hasAttribute("data-indeterminate")).toBe(true);
    expect(indeterminate.hasAttribute("aria-valuenow")).toBe(false);
  });

  test("轨道与指示条都在，数值可见但读屏不重复念（aria-hidden）", () => {
    const { container } = render(<Progress value={30} label="上传进度" showValue />);
    expect(container.querySelector("[data-slot='progress-track']")).toBeTruthy();
    expect(container.querySelector("[data-slot='progress-indicator']")).toBeTruthy();
    const value = container.querySelector("[data-slot='progress-value']");
    expect(value?.getAttribute("aria-hidden")).toBe("true");
  });
});
