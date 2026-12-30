// 渲染层：头像的 `data-role`、尺寸档、字母回退与图片。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Avatar } from "../Avatar.tsx";

describe("头像渲染层", () => {
  test("没有照片时显示字母：data-role 与尺寸档落在根上", () => {
    const { container } = render(<Avatar alt="Ada Lovelace" fallback="AL" />);
    const root = container.querySelector("[data-role='avatar']");
    expect(root?.getAttribute("data-size")).toBe("md");
    expect(root?.getAttribute("data-loading-status")).toBe("idle");
    expect(screen.getByText("AL")).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
  });

  test("有照片时图片带 alt；尺寸档走 data-size", () => {
    const { container } = render(
      <Avatar src="https://example.com/ada.png" alt="Ada Lovelace" fallback="AL" size="lg" />,
    );
    const image = screen.getByAltText("Ada Lovelace");
    expect(image.getAttribute("src")).toBe("https://example.com/ada.png");
    expect(image.getAttribute("data-slot")).toBe("avatar-image");
    expect(container.querySelector("[data-role='avatar']")?.getAttribute("data-size")).toBe("lg");
  });
});
