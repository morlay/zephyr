// 渲染层：输入框的原生属性透传、前置图标、onChange 事件与 ref 落点。

import { fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { inputStyle, inputWrapBareStyle, inputWrapStyle } from "../Input.css.ts";
import { Input } from "../Input.tsx";

describe("输入框渲染层", () => {
  test("外壳带 data-role 与外壳类；图标与原生 input 都在里面，属性透传", () => {
    const { container } = render(
      <Input
        icon={<span data-testid="glyph" />}
        type="search"
        placeholder="搜索会话"
        aria-label="搜索"
        data-filter="search"
      />,
    );
    const wrap = container.querySelector("[data-role='input']");
    if (!(wrap instanceof HTMLElement)) throw new Error("缺 data-role=input 的外壳");
    expect(wrap.className).toContain(inputWrapStyle);
    expect(within(wrap).getByTestId("glyph")).toBeTruthy();
    const input = screen.getByRole<HTMLInputElement>("searchbox", { name: "搜索" });
    expect(input.getAttribute("placeholder")).toBe("搜索会话");
    expect(input.getAttribute("data-filter")).toBe("search");
    expect(input.getAttribute("data-slot")).toBe("input");
    expect(input.className).toContain(inputStyle);
  });

  test("裸档（bare）：外壳不带描边那一格（给自己画框的容器用，如 `SearchBar` 的框）", () => {
    const { container, unmount } = render(
      <Input bare type="search" aria-label="搜索" data-filter="search" />,
    );
    const wrap = container.querySelector("[data-role='input']");
    if (!(wrap instanceof HTMLElement)) throw new Error("缺 data-role=input 的外壳");
    expect(wrap.className).toContain(inputWrapBareStyle);
    expect(wrap.className).not.toContain(inputWrapStyle);
    // 原生 input 与属性照旧（裸的只是外壳）。
    const input = screen.getByRole<HTMLInputElement>("searchbox", { name: "搜索" });
    expect(input.getAttribute("data-filter")).toBe("search");
    expect(input.className).toContain(inputStyle);
    unmount();
    // 默认档仍是带描边那一格。
    const plain = render(<Input aria-label="搜索" />);
    const plainWrap = plain.container.querySelector("[data-role='input']");
    if (!(plainWrap instanceof HTMLElement)) throw new Error("缺 data-role=input 的外壳");
    expect(plainWrap.className).toContain(inputWrapStyle);
    expect(plainWrap.className).not.toContain(inputWrapBareStyle);
  });

  test("受控输入：change 事件带回新值；ref 落到原生 input", () => {
    const anchor = createRef<HTMLInputElement>();
    const seen: string[] = [];
    render(
      <Input
        ref={anchor}
        value=""
        aria-label="搜索"
        onChange={(event) => {
          seen.push(event.currentTarget.value);
        }}
      />,
    );
    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "搜索" });
    expect(anchor.current).toBe(input);
    fireEvent.change(input, { target: { value: "编码" } });
    expect(seen).toEqual(["编码"]);
  });
});
