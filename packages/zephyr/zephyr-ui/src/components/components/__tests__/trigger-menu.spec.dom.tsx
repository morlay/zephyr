// 渲染层 + 行为：触发菜单的 `data-role`、无障碍名、打字触发与建议清单。

import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import type { TriggerDefinition } from "@ui-sdk/react/trigger-menu";
import { TriggerMenu } from "../TriggerMenu.tsx";

const TRIGGERS: readonly TriggerDefinition[] = [
  {
    char: "@",
    items: [
      { value: "ada", label: "Ada Lovelace" },
      { value: "grace", label: "Grace Hopper" },
    ],
  },
];

/** 受控输入的壳（值与回调由调用方持有）。 */
function Controlled({ onValueChange }: { onValueChange?: (next: string) => void }) {
  const [text, setText] = useState("");
  return (
    <TriggerMenu
      triggers={TRIGGERS}
      label="消息"
      placeholder="输入 @ 提及成员"
      value={text}
      onValueChange={(next) => {
        setText(next);
        onValueChange?.(next);
      }}
    />
  );
}

describe("触发菜单渲染层", () => {
  test("输入框：data-role=trigger-menu-input、无障碍名与提示文字；读屏状态在位", () => {
    render(<Controlled />);
    const input = screen.getByRole("textbox", { name: "消息" });
    expect(input.getAttribute("data-role")).toBe("trigger-menu-input");
    expect(input.getAttribute("placeholder")).toBe("输入 @ 提及成员");
    expect(document.querySelector("[data-role='trigger-menu-status']")).toBeTruthy();
  });

  // 建议浮层打不开在 happy-dom 里测：ui-sdk 只在「用户输入」（`isTrusted` 为真的 input 事件）时开列表，
  // 合成的 `fireEvent.change` 不算（`@ui-sdk/core` 的 `textFieldAdapter` 算 `user = trusted(event)`）——
  // 这一条只钉住受控写入与关闭态；打开后的状态矩阵在 gallery 的人工外观回归里看。
  test("受控写入：回调收到新文本，未打开时不渲染浮层", () => {
    const seen: string[] = [];
    render(
      <Controlled
        onValueChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const input = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "消息" });
    fireEvent.change(input, { target: { value: "@" } });
    expect(seen).toEqual(["@"]);
    expect(input.value).toBe("@");
    expect(document.querySelector("[data-slot='trigger-menu-content']")).toBeNull();
  });
});
