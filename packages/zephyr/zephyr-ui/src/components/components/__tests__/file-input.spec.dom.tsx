// 渲染层 + 行为：文件输入的拖放区、文件列表、移除回调与禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { fileInputDropzoneRecipe } from "../FileInput.css.ts";
import { FileInput } from "../FileInput.tsx";

/** 一处固定文案。 */
const LABELS = {
  label: "把文件拖到这里",
  triggerLabel: "选择文件",
  removeLabel: "移除",
} as const;

/** 造一个替身文件（happy-dom 的 File 有 name / size）。 */
function fakeFile(name: string, text = "hello"): File {
  return new File([text], name, { type: "text/plain" });
}

describe("文件输入渲染层", () => {
  test("拖放区带拖放卡 recipe 的类，选文件按钮的无障碍名走本包文案", () => {
    const { container } = render(<FileInput value={[]} onChange={() => {}} {...LABELS} />);
    const root = container.querySelector("[data-role='file-input']");
    expect(root?.getAttribute("data-slot")).toBe("file-input");
    const dropzone = container.querySelector("[data-role='file-input-dropzone']");
    expect(dropzone?.getAttribute("data-slot")).toBe("file-input-dropzone");
    expect(dropzone?.className).toContain(fileInputDropzoneRecipe.classNames.base);
    expect(screen.getByText("把文件拖到这里")).toBeTruthy();
    expect(screen.getByRole("button", { name: "选择文件" })).toBeTruthy();
  });

  test("空列表时不画列表项；有一份文件时一行列出名称与大小", () => {
    const { container, unmount } = render(<FileInput value={[]} onChange={() => {}} {...LABELS} />);
    expect(container.querySelectorAll("[data-role='file-input-item']").length).toBe(0);
    unmount();

    const listed = render(
      <FileInput value={[fakeFile("report.txt")]} onChange={() => {}} {...LABELS} />,
    );
    const items = listed.container.querySelectorAll("[data-role='file-input-item']");
    expect(items.length).toBe(1);
    expect(items[0]?.textContent).toContain("report.txt");
    expect(
      listed.container.querySelector("[data-role='file-input-list']")?.getAttribute("role"),
    ).toBe("list");
  });

  test("点移除按钮走 onChange([])（把那份文件拿掉）", () => {
    const seen: (readonly File[])[] = [];
    render(
      <FileInput
        value={[fakeFile("report.txt")]}
        onChange={(next) => {
          seen.push(next);
        }}
        {...LABELS}
      />,
    );
    const remove = screen.getByRole("button", { name: "移除：report.txt" });
    expect(remove.getAttribute("data-role")).toBe("file-input-item-remove");
    fireEvent.click(remove);
    expect(seen.map((files) => files.length)).toEqual([0]);
  });

  test("禁用：根落 data-disabled，选文件按钮 disabled", () => {
    const { container } = render(<FileInput value={[]} onChange={() => {}} disabled {...LABELS} />);
    expect(container.querySelector("[data-role='file-input']")?.hasAttribute("data-disabled")).toBe(
      true,
    );
    expect(screen.getByRole("button", { name: "选择文件" }).hasAttribute("disabled")).toBe(true);
  });
});
