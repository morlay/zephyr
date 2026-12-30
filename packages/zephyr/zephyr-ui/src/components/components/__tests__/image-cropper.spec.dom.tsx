// 渲染层：图片裁剪器的视口、裁剪框（未加载时 hidden）、八个把手与控件行。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { ImageCropper } from "../ImageCropper.tsx";

/** 四处文案与图片地址（happy-dom 不加载图片，裁剪框停在 hidden 档）。 */
const PROPS = {
  src: "https://example.com/photo.png",
  label: "裁剪区域",
  zoomLabel: "缩放",
  rotateLabel: "旋转",
  flipLabel: "翻转",
} as const;

describe("图片裁剪器渲染层", () => {
  test("根是 group：视口、图片与控件行都在", () => {
    const { container } = render(<ImageCropper {...PROPS} />);
    const root = container.querySelector("[data-role='image-cropper']");
    expect(root?.getAttribute("role")).toBe("group");
    expect(root?.getAttribute("data-mode")).toBe("box");
    const viewport = container.querySelector("[data-slot='image-cropper-viewport']");
    expect(viewport?.getAttribute("style")).toContain("position: relative");
    const image = screen.getByRole("img");
    expect(image.getAttribute("src")).toBe("https://example.com/photo.png");
  });

  test("裁剪框与八个把手都在；图片没加载完之前裁剪框是 hidden", () => {
    const { container } = render(<ImageCropper {...PROPS} />);
    const selection = container.querySelector("[data-role='image-cropper-selection']");
    expect(selection?.getAttribute("role")).toBe("slider");
    expect(selection?.getAttribute("aria-label")).toBe("裁剪区域");
    expect(selection?.hasAttribute("hidden")).toBe(true);
    expect(container.querySelectorAll("[data-role='image-cropper-handle']").length).toBe(8);
    expect(container.querySelector("[data-slot='image-cropper-grid']")).toBeTruthy();
  });

  test("控件行：缩放滑块与旋转 / 翻转按钮各有名字", () => {
    render(<ImageCropper {...PROPS} />);
    expect(screen.getByRole("slider", { name: "缩放" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "旋转" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "翻转" })).toBeTruthy();
  });
});
