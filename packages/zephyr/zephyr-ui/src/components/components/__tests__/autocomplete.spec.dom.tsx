// 渲染层 + 行为：自动补全的 `data-role`、无障碍名、打字过滤与选中建议。

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Autocomplete } from "../Autocomplete.tsx";

const SUGGESTIONS = ["深度求索", "深度学习的书", "其它"];

/** 浮层里真正露出来的建议文本（被过滤掉的行挂 `hidden`，仍留在 DOM 里）。 */
function visibleItems(): string[] {
  return [...document.querySelectorAll("[data-role='autocomplete-item']")]
    .filter((item) => !item.hasAttribute("hidden"))
    .map((item) => item.textContent ?? "");
}

describe("自动补全渲染层", () => {
  test("输入框与展开按钮各自带无障碍名，根带 data-role", () => {
    const { container } = render(
      <Autocomplete
        value=""
        suggestions={SUGGESTIONS}
        label="搜索关键词"
        toggleLabel="展开建议"
        emptyLabel="没有匹配的建议"
        onChange={() => {}}
      />,
    );
    expect(container.querySelector("[data-role='autocomplete']")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "搜索关键词" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "展开建议" })).toBeTruthy();
  });

  test("打字：文本走回调、建议浮层随输入过滤（不匹配的项挂 hidden），点一条把文本填成它", async () => {
    const seen: string[] = [];
    // 受控：把 onChange 写回 value，过滤才跟着文本走。
    function Controlled(): ReactNode {
      const [text, setText] = useState("");
      return (
        <Autocomplete
          value={text}
          suggestions={SUGGESTIONS}
          label="搜索关键词"
          toggleLabel="展开建议"
          emptyLabel="没有匹配的建议"
          onChange={(next) => {
            seen.push(next);
            setText(next);
          }}
        />
      );
    }
    render(<Controlled />);
    const input = screen.getByRole("combobox", { name: "搜索关键词" });
    fireEvent.input(input, { target: { value: "深度" } });
    expect(seen).toEqual(["深度"]);
    // 打字本身会打开列表（不必再点展开按钮：那会把列表关掉）；三条建议里两条含「深度」的不挂 hidden。
    await waitFor(() => {
      expect(visibleItems()).toEqual(["深度求索", "深度学习的书"]);
    });
    fireEvent.click(document.querySelector("[data-role='autocomplete-item']")!);
    expect(seen[seen.length - 1]).toBe("深度求索");
  });

  test("禁用：输入框 disabled，根落 data-disabled", () => {
    const { container } = render(
      <Autocomplete
        value=""
        suggestions={SUGGESTIONS}
        label="搜索关键词"
        toggleLabel="展开建议"
        emptyLabel="没有匹配的建议"
        disabled
        onChange={() => {}}
      />,
    );
    expect(
      container.querySelector("[data-role='autocomplete']")?.hasAttribute("data-disabled"),
    ).toBe(true);
    expect(screen.getByRole("combobox", { name: "搜索关键词" }).hasAttribute("disabled")).toBe(
      true,
    );
  });
});
