// 渲染层 + 行为：指令面板的 `data-role`、无障碍名、过滤与执行。

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Command } from "../Command.tsx";

const COMMANDS = [
  { value: "new-chat", label: "新建会话", shortcut: "mod+n" },
  { value: "archive", label: "归档会话" },
  { value: "delete", label: "删除会话", disabled: true },
];

/** 列表里真正露出来的指令（被过滤掉的行挂 `hidden`，仍留在 DOM 里）。 */
function visibleItems(): string[] {
  return [...document.querySelectorAll("[data-role='command-item']")]
    .filter((item) => !item.hasAttribute("hidden"))
    .map((item) => item.textContent ?? "");
}

describe("指令面板渲染层", () => {
  test("根带 data-role，搜索框有无障碍名，指令行都在", () => {
    const { container } = render(
      <Command
        commands={COMMANDS}
        label="搜索指令"
        emptyLabel="没有匹配的指令"
        onAction={() => {}}
      />,
    );
    expect(container.querySelector("[data-role='command']")).toBeTruthy();
    // 带 `aria-autocomplete="list"` 的输入框在无障碍树里是 combobox（不是 textbox）。
    expect(screen.getByRole("combobox", { name: "搜索指令" })).toBeTruthy();
    expect(document.querySelectorAll("[data-role='command-item']").length).toBe(3);
  });

  test("点一行执行指令（值走 onAction）", () => {
    const seen: string[] = [];
    render(
      <Command
        commands={COMMANDS}
        label="搜索指令"
        emptyLabel="没有匹配的指令"
        onAction={(value) => {
          seen.push(value);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("option", { name: /新建会话/u }));
    expect(seen).toEqual(["new-chat"]);
  });

  test("打字过滤：只剩匹配的行（其余挂 hidden），没有匹配时显示空文案", async () => {
    render(
      <Command
        commands={COMMANDS}
        label="搜索指令"
        emptyLabel="没有匹配的指令"
        onAction={() => {}}
      />,
    );
    const input = screen.getByRole("combobox", { name: "搜索指令" });
    fireEvent.input(input, { target: { value: "归档" } });
    await waitFor(() => {
      expect(visibleItems()).toEqual(["归档会话"]);
    });
    fireEvent.input(input, { target: { value: "不存在的指令" } });
    await waitFor(() => {
      expect(visibleItems()).toEqual([]);
      expect(document.querySelector("[data-slot='command-empty']")?.textContent).toBe(
        "没有匹配的指令",
      );
    });
  });
});
