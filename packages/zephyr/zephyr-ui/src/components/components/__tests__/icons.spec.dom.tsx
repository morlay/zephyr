// 渲染层：图标是本包内联的 svg（lucide 的字形数据搬进 `components/icons/icons.tsx`）——
// `data-icon="lucide-<name>"`、24 视框、`currentColor` 描边、`aria-hidden` 缺省 true、边长由 `size` 给。

import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Check, Settings, TriangleAlert } from "../../icons/icons.tsx";

describe("内联图标（lucide 字形）", () => {
  test("svg 外壳：data-icon、24 视框、currentColor 描边、描边档、aria-hidden、子元素是内联 path", () => {
    const { container } = render(<Check size={16} strokeWidth={1.5} aria-hidden="true" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("data-icon")).toBe("lucide-check");
    expect(svg?.getAttribute("width")).toBe("16");
    expect(svg?.getAttribute("height")).toBe("16");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg?.getAttribute("stroke")).toBe("currentColor");
    expect(svg?.getAttribute("stroke-width")).toBe("1.5");
    expect(svg?.getAttribute("aria-hidden"), "图标对无障碍隐藏").toBe("true");
    expect(svg?.querySelector("path")?.getAttribute("d")).toBe("M20 6 9 17l-5-5");
    expect(svg?.querySelector("use"), "几何内联，不引外部符号").toBeNull();
  });

  test("缺省：24px、1.5 描边、aria-hidden 仍是 true（装饰性）", () => {
    const { container } = render(<Check />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("24");
    expect(svg?.getAttribute("height")).toBe("24");
    expect(svg?.getAttribute("stroke-width")).toBe("1.5");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });

  test("多子元素字形（circle / path）都直接是 svg 的子元素；data-icon 跟 lucide 的图标名", () => {
    const { container } = render(<Settings size={16} strokeWidth={1.5} aria-hidden="true" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("data-icon")).toBe("lucide-settings");
    expect(svg?.querySelectorAll("path").length).toBe(1);
    expect(svg?.querySelectorAll("circle").length).toBe(1);
  });

  test("TriangleAlert 的 data-icon 是 lucide 的 `triangle-exclamation-point`", () => {
    const { container } = render(<TriangleAlert size={18} strokeWidth={1.5} aria-hidden="true" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("data-icon")).toBe("lucide-triangle-exclamation-point");
    expect(svg?.getAttribute("width")).toBe("18");
    expect(svg?.querySelectorAll("path").length).toBe(3);
  });

  test("className 落在 svg 上（CSS 的 `svg` 规则照旧命中）", () => {
    const { container } = render(
      <Check size={10} strokeWidth={1.5} aria-hidden="true" className="chev" />,
    );
    expect(container.querySelector("svg")?.getAttribute("class")).toBe("chev");
  });
});
