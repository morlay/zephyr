// 渲染层 + 行为：密码输入的 `data-role`、无障碍名、显隐切换、打字与禁用。

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { PasswordInput } from "../PasswordInput.tsx";

describe("密码输入渲染层", () => {
  test("输入框是 password，切换按钮叫「显示密码」且 aria-pressed=false", () => {
    const { container } = render(
      <PasswordInput
        value="secret"
        label="口令"
        showLabel="显示密码"
        hideLabel="隐藏密码"
        onChange={() => {}}
      />,
    );
    expect(container.querySelector("[data-role='password-input']")).toBeTruthy();
    const input = screen.getByLabelText<HTMLInputElement>("口令");
    expect(input.type).toBe("password");
    expect(input.value).toBe("secret");
    const toggle = screen.getByRole("button", { name: "显示密码" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(toggle.getAttribute("data-slot")).toBe("password-input-toggle");
  });

  test("点切换：输入框变明文、按钮名换成「隐藏密码」", async () => {
    render(
      <PasswordInput
        value="secret"
        label="口令"
        showLabel="显示密码"
        hideLabel="隐藏密码"
        onChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "显示密码" }));
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLInputElement>("口令").type).toBe("text");
      expect(screen.getByRole("button", { name: "隐藏密码" }).getAttribute("aria-pressed")).toBe(
        "true",
      );
    });
  });

  test("打字请求新值（只回调，不改自己）", () => {
    const seen: string[] = [];
    render(
      <PasswordInput
        value=""
        label="口令"
        showLabel="显示密码"
        hideLabel="隐藏密码"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.input(screen.getByLabelText("口令"), { target: { value: "hunter2" } });
    expect(seen).toEqual(["hunter2"]);
  });

  test("禁用：根落 data-disabled，输入框与切换按钮都 disabled", () => {
    const { container } = render(
      <PasswordInput
        value="secret"
        disabled
        label="口令"
        showLabel="显示密码"
        hideLabel="隐藏密码"
        onChange={() => {}}
      />,
    );
    expect(
      container.querySelector("[data-role='password-input']")?.getAttribute("data-disabled"),
    ).toBe("");
    expect(screen.getByLabelText("口令").hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "显示密码" }).hasAttribute("disabled")).toBe(true);
  });
});
