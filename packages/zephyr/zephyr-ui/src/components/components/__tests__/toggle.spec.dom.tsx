// 渲染层 + 行为：可选中胶囊的 `data-role`、无障碍名、按下态与禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Toggle } from "../Toggle.tsx";

describe("可选中胶囊渲染层", () => {
  test("画 role=button：名字走 label，状态走 aria-pressed 与 data-pressed", () => {
    render(<Toggle pressed={false} label="仅看未读" onChange={() => {}} />);
    const toggle = screen.getByRole("button", { name: "仅看未读" });
    expect(toggle.getAttribute("data-role")).toBe("toggle");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(toggle.hasAttribute("data-pressed")).toBe(false);
  });

  test("按下态：aria-pressed=true 且落 data-pressed（上游用 .active 类，本包挂在属性上）", () => {
    render(<Toggle pressed label="仅看未读" onChange={() => {}} />);
    const toggle = screen.getByRole("button", { name: "仅看未读" });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(toggle.getAttribute("data-pressed")).toBe("");
  });

  test("点击请求下一个状态（只回调，不改自己）", () => {
    const seen: boolean[] = [];
    render(
      <Toggle
        pressed={false}
        label="仅看未读"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "仅看未读" }));
    expect(seen).toEqual([true]);
    expect(screen.getByRole("button", { name: "仅看未读" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
  });

  test("禁用：原生 disabled、data-disabled、点不动", () => {
    let calls = 0;
    render(
      <Toggle
        pressed={false}
        disabled
        label="锁死的胶囊"
        onChange={() => {
          calls += 1;
        }}
      />,
    );
    const toggle = screen.getByRole<HTMLButtonElement>("button", { name: "锁死的胶囊" });
    expect(toggle.disabled).toBe(true);
    expect(toggle.getAttribute("data-disabled")).toBe("");
    fireEvent.click(toggle);
    expect(calls).toBe(0);
  });
});
