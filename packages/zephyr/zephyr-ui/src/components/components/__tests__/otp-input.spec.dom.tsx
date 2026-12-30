// 渲染层 + 行为：一次性口令的 `data-role`、无障碍名、位数、打字与禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { OtpInput } from "../OtpInput.tsx";

describe("一次性口令渲染层", () => {
  test("根带 data-role，格子数等于位数，真正的输入带无障碍名与当前值", () => {
    const { container } = render(<OtpInput value="123" label="验证码" onChange={() => {}} />);
    expect(container.querySelector("[data-role='otp-input']")).toBeTruthy();
    const slots = document.querySelectorAll("[data-role='otp-input-slot']");
    expect(slots.length).toBe(6);
    expect(slots[0]?.getAttribute("data-filled")).toBe("");
    expect(slots[3]?.hasAttribute("data-filled")).toBe(false);
    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "验证码" });
    expect(input.value).toBe("123");
  });

  test("位数可改：length=4 就四格", () => {
    render(<OtpInput value="" label="验证码" length={4} onChange={() => {}} />);
    expect(document.querySelectorAll("[data-role='otp-input-slot']").length).toBe(4);
  });

  test("打字请求新口令（只回调，不改自己）", () => {
    const seen: string[] = [];
    render(
      <OtpInput
        value=""
        label="验证码"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const input = screen.getByRole("textbox", { name: "验证码" });
    fireEvent.input(input, { target: { value: "123456" } });
    expect(seen).toEqual(["123456"]);
  });

  test("禁用：根落 data-disabled，输入 disabled", () => {
    const { container } = render(
      <OtpInput value="123" label="验证码" disabled onChange={() => {}} />,
    );
    expect(container.querySelector("[data-role='otp-input']")?.hasAttribute("data-disabled")).toBe(
      true,
    );
    expect(screen.getByRole("textbox", { name: "验证码" }).hasAttribute("disabled")).toBe(true);
  });
});
