// 渲染层：分隔线的 `data-role`、role 与朝向属性。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Separator } from "../Separator.tsx";

describe("分隔线渲染层", () => {
  test("水平线：role=separator、data-role、朝向属性", () => {
    render(<Separator />);
    const sep = screen.getByRole("separator");
    expect(sep.getAttribute("data-role")).toBe("separator");
    expect(sep.getAttribute("data-slot")).toBe("separator");
    expect(sep.getAttribute("aria-orientation")).toBe("horizontal");
    expect(sep.getAttribute("data-orientation")).toBe("horizontal");
  });

  test("竖线：朝向换成 vertical", () => {
    render(<Separator orientation="vertical" />);
    const sep = screen.getByRole("separator");
    expect(sep.getAttribute("aria-orientation")).toBe("vertical");
    expect(sep.getAttribute("data-orientation")).toBe("vertical");
  });

  test("decorative：role=none（读屏跳过），data-role 仍在", () => {
    const { container } = render(<Separator decorative />);
    const sep = container.querySelector("[data-role='separator']");
    expect(sep?.getAttribute("role")).toBe("none");
    expect(screen.queryByRole("separator")).toBeNull();
  });
});
