// 渲染层：图标只引用主题的符号精灵（`data-icon` = 符号 id），默认尺寸照上游 artwork，`aria-hidden`。

import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import {
  IconArchiveOutlineRegular,
  IconChevronDownOutlineRegular,
  IconCloseOutlineRegular,
} from "../../icons/icons.tsx";

describe("图标渲染层", () => {
  test("符号名 + 默认尺寸 + aria-hidden + use 指向同一条符号", () => {
    const { container } = render(<IconArchiveOutlineRegular />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("data-icon")).toBe("dsw-icon-archive-outline-regular");
    expect(svg?.getAttribute("width")).toBe("20");
    expect(svg?.getAttribute("height")).toBe("20");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.querySelector("use")?.getAttribute("href")).toBe(
      "#dsw-icon-archive-outline-regular",
    );
  });

  test("size 覆盖默认尺寸；className 落在 svg 上", () => {
    const { container } = render(<IconChevronDownOutlineRegular size={10} className="chev" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("data-icon")).toBe("dsw-icon-chevron-down-outline-regular");
    expect(svg?.getAttribute("width")).toBe("10");
    expect(svg?.getAttribute("height")).toBe("10");
    expect(svg?.getAttribute("class")).toBe("chev");
  });

  test("另一枚图标：关闭的符号与默认 16px", () => {
    const { container } = render(<IconCloseOutlineRegular />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("data-icon")).toBe("dsw-icon-close-outline-regular");
    expect(svg?.getAttribute("width")).toBe("16");
  });
});
