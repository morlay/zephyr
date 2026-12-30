// 渲染层 + 行为：令牌输入的 `data-role`、无障碍名、令牌 chip 与改动回调。

import type { TokenInputValue } from "@ui-sdk/react/token-input";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { TokenInput } from "../TokenInput.tsx";

const VALUE: TokenInputValue = ["你好 ", { type: "mention", value: "ada", label: "Ada" }, " 请看"];

describe("令牌输入渲染层", () => {
  test("编辑区带 data-role 与无障碍名，空值落 data-empty", () => {
    const { container } = render(
      <TokenInput value={[]} label="消息" placeholder="输入内容" onChange={() => {}} />,
    );
    expect(container.querySelector("[data-role='token-input']")).toBeTruthy();
    const editor = screen.getByRole("textbox", { name: "消息" });
    expect(editor.getAttribute("data-slot")).toBe("token-input-editor");
    expect(editor.hasAttribute("data-empty")).toBe(true);
    expect(editor.getAttribute("aria-placeholder")).toBe("输入内容");
  });

  test("令牌渲染成 chip（带 data-role 与删除按钮）", async () => {
    render(<TokenInput value={VALUE} label="消息" onChange={() => {}} />);
    await waitFor(() => {
      expect(document.querySelectorAll("[data-role='token-input-token']").length).toBe(1);
    });
    const token = document.querySelector("[data-role='token-input-token']");
    expect(token?.textContent).toContain("Ada");
    expect(document.querySelector("[data-role='token-input-token-remove']")).toBeTruthy();
  });

  test("点令牌上的删除按钮请求新值（token 被移除）", async () => {
    const seen: unknown[] = [];
    render(
      <TokenInput
        value={VALUE}
        label="消息"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    await waitFor(() => {
      expect(document.querySelector("[data-role='token-input-token-remove']")).toBeTruthy();
    });
    fireEvent.click(
      screen
        .getByRole("textbox", { name: "消息" })
        .parentElement?.querySelector("[data-role='token-input-token-remove']") ?? document.body,
    );
    await waitFor(() => {
      expect(seen.length).toBeGreaterThan(0);
    });
    expect(JSON.stringify(seen[seen.length - 1])).not.toContain("mention");
  });

  test("禁用：编辑区落 data-disabled、contenteditable=false，输入 disabled", () => {
    const { container } = render(
      <TokenInput value={VALUE} label="消息" disabled onChange={() => {}} />,
    );
    expect(
      container.querySelector("[data-role='token-input']")?.hasAttribute("data-disabled"),
    ).toBe(true);
    expect(screen.getByRole("textbox", { name: "消息" }).getAttribute("contenteditable")).toBe(
      "false",
    );
  });
});
