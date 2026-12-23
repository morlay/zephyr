// 判据（票 39 ⑥）：设置入口要的「齿轮」图标在本包图标集里——与上游 `IconSettingsOutlineMedium` 同一个符号
// （`settings-outline`，`medium` 档），默认 16px、颜色跟 `currentColor`、对无障碍隐藏。
import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { IconSettingsOutlineMedium } from "../icons/icons.tsx";

describe("设置图标（齿轮）", () => {
  test("符号是 `dsw-icon-settings-outline-medium`，默认 16px，可用 `size` 覆盖", () => {
    const view = render(<IconSettingsOutlineMedium />);
    const svg = view.container.querySelector("svg");
    expect(svg?.getAttribute("data-icon")).toBe("dsw-icon-settings-outline-medium");
    expect(svg?.getAttribute("width")).toBe("16");
    expect(svg?.getAttribute("height")).toBe("16");
    expect(svg?.getAttribute("aria-hidden"), "图标对无障碍隐藏").toBe("true");
    expect(
      view.container.querySelector("use")?.getAttribute("href"),
      "引用主题精灵里那条符号（几何不抄进本包）",
    ).toBe("#dsw-icon-settings-outline-medium");
    view.unmount();

    const big = render(<IconSettingsOutlineMedium size={20} />);
    expect(big.container.querySelector("svg")?.getAttribute("width")).toBe("20");
    big.unmount();
  });
});
