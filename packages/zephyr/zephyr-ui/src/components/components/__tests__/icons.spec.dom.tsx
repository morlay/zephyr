// 渲染层：图标是 lucide-react 的组件（源码 `import { Check } from "lucide-react"`），测试里由**同一份图标内联插件**
// 展开（与 dev / 构建链同形，见 `zephyr-dev/src/cordis-assets/icon-inline.ts`）——`class` 含 `lucide lucide-<kebab>`、
// 24 视框、`currentColor` 描边、`aria-hidden` 缺省 true、尺寸由 `size` 给。

import { render } from "@testing-library/react";
import { Check, Settings, TriangleAlert } from "lucide-react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

describe("图标（lucide-react 组件，由打包链内联）", () => {
  test("svg 外壳：class、24 视框、currentColor 描边、描边档、aria-hidden、子元素是内联 path", () => {
    const { container } = render(<Check size={16} strokeWidth={1.5} aria-hidden="true" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("class")).toBe("lucide lucide-check");
    expect(svg?.getAttribute("width")).toBe("16");
    expect(svg?.getAttribute("height")).toBe("16");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg?.getAttribute("stroke")).toBe("currentColor");
    expect(svg?.getAttribute("stroke-width")).toBe("1.5");
    expect(svg?.getAttribute("aria-hidden"), "图标对无障碍隐藏").toBe("true");
    expect(svg?.querySelector("path")?.getAttribute("d")).toBe("M20 6 9 17l-5-5");
    expect(svg?.querySelector("use"), "几何内联，不引外部符号").toBeNull();
  });

  test("缺省：24px、2px 描边（lucide 的缺省）、aria-hidden 仍是 true（装饰性）", () => {
    const { container } = render(<Check />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("24");
    expect(svg?.getAttribute("height")).toBe("24");
    expect(svg?.getAttribute("stroke-width")).toBe("2");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });

  test("className 落在 svg 上并与 lucide 的类合并（CSS 的 `svg` 规则照旧命中）", () => {
    const { container } = render(
      <Check size={10} strokeWidth={1.5} aria-hidden="true" className="chev" />,
    );
    expect(container.querySelector("svg")?.getAttribute("class")).toBe("lucide lucide-check chev");
  });

  test("别名图标的 class：TriangleAlert 是 lucide 的 triangle-exclamation-point（别名类也在）", () => {
    const { container } = render(<TriangleAlert size={18} strokeWidth={1.5} aria-hidden="true" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("class")).toContain("lucide-triangle-alert");
    expect(svg?.getAttribute("width")).toBe("18");
    expect(svg?.querySelectorAll("path").length).toBe(3);
  });

  test("多子元素字形（circle / path）都直接是 svg 的子元素", () => {
    const { container } = render(<Settings size={16} strokeWidth={1.5} aria-hidden="true" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("class")).toBe("lucide lucide-settings");
    expect(svg?.querySelectorAll("path").length).toBe(1);
    expect(svg?.querySelectorAll("circle").length).toBe(1);
  });

  test("传了可访问属性时不加 aria-hidden（lucide 的行为）", () => {
    const { container } = render(<Check size={16} strokeWidth={1.5} aria-label="已完成" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBeNull();
    expect(svg?.getAttribute("aria-label")).toBe("已完成");
  });
});
