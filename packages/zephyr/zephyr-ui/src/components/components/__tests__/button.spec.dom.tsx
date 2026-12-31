// 渲染层：断言 `data-role` 与可访问属性（样式只在浏览器里看，这里不断言几何）。

import { act, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { buttonRecipe } from "../Button.css.ts";
import { Button } from "../Button.tsx";

describe("按钮渲染层", () => {
  test("画原生 button：data-role 与文字 / 图标 / 档位类", () => {
    render(
      <Button variant="outline" size="sm" icon={<span data-testid="glyph" />}>
        添加
      </Button>,
    );

    const button = screen.getByRole("button", { name: "添加" });
    expect(button.getAttribute("data-role")).toBe("button");
    expect(button.getAttribute("data-slot")).toBe("button");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.className).toContain(buttonRecipe.classNames.base);
    expect(button.className).toContain(buttonRecipe.classNames.variants.variant.outline ?? "");
    expect(button.className).toContain(buttonRecipe.classNames.variants.size.sm ?? "");
    expect(button.querySelector("[data-testid='glyph']")).toBeTruthy();
  });

  test("tone=danger 与 primary 的组合同在一条 recipe 上（compound 变体换错误色，不另挂差异表）", () => {
    // `tone` 自己不改别的档（空变体），danger 的视觉由 compoundVariants 只在 primary 上补 ——
    // 所以带与不带 tone 的类名不同，且都来自同一条 recipe。
    expect(buttonRecipe({ variant: "primary", tone: "danger" })).not.toBe(
      buttonRecipe({ variant: "primary" }),
    );
    render(
      <Button variant="primary" tone="danger">
        删除
      </Button>,
    );
    const button = screen.getByRole("button", { name: "删除" });
    expect(button.className).toContain(buttonRecipe.classNames.variants.variant.primary ?? "");
    expect(button.className).toContain(buttonRecipe.classNames.base);
  });

  test("disabled：原生 disabled，点击不触发 onClick", () => {
    let calls = 0;
    render(
      <Button
        disabled
        onClick={() => {
          calls += 1;
        }}
      >
        保存
      </Button>,
    );

    const button = screen.getByRole<HTMLButtonElement>("button", { name: "保存" });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(calls).toBe(0);
  });

  test("loading（异步按下）：aria-busy + aria-disabled，期间再次点击不重复触发，落定后恢复", async () => {
    let resolveAction: (() => void) | undefined;
    let calls = 0;
    render(
      <Button
        // oxlint-disable-next-line typescript/no-misused-promises -- 异步按下故意返回 Promise：按钮据此进入 loading（pending）。
        onClick={() => {
          calls += 1;
          return new Promise<void>((resolve) => {
            resolveAction = resolve;
          });
        }}
      >
        提交
      </Button>,
    );

    const button = screen.getByRole("button", { name: "提交" });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(calls).toBe(1);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.getAttribute("aria-disabled")).toBe("true");

    fireEvent.click(button);
    expect(calls).toBe(1);

    await act(async () => {
      resolveAction?.();
      await Promise.resolve();
    });
    expect(button.getAttribute("aria-busy")).toBeNull();
    expect(button.getAttribute("aria-disabled")).toBeNull();

    await act(async () => {
      fireEvent.click(button);
    });
    expect(calls).toBe(2);
  });

  test("键盘触发：按钮可聚焦，Enter/Space 由原生 button 兑成 click 后走同一个按下意图", async () => {
    let calls = 0;
    render(
      <Button
        onClick={() => {
          calls += 1;
        }}
      >
        确认
      </Button>,
    );

    const button = screen.getByRole("button", { name: "确认" });
    button.focus();
    expect(document.activeElement).toBe(button);
    // 原生 button 的 Enter / Space 由浏览器兑成 click（detail 0）；这里模拟那次激活。
    fireEvent.keyDown(button, { key: "Enter" });
    await act(async () => {
      fireEvent.click(button, { detail: 0 });
      fireEvent.keyUp(button, { key: "Enter" });
    });
    expect(calls).toBe(1);
  });

  test("调用方给的 aria-busy 原样保留；disabled 由行为落到元素上", () => {
    const { rerender } = render(<Button aria-busy="true">删除</Button>);
    const button = screen.getByRole("button", { name: "删除" });
    expect(button.getAttribute("aria-busy")).toBe("true");

    rerender(<Button disabled>删除</Button>);
    expect(button.getAttribute("disabled")).not.toBeNull();
  });

  test("两种禁用落点：普通 disabled 是原生属性，focusableWhenDisabled 只落 aria-disabled + data-disabled（禁用视觉由 recipe 的 state 变体给）", () => {
    const { rerender } = render(<Button disabled>保存</Button>);
    const plain = screen.getByRole<HTMLButtonElement>("button", { name: "保存" });
    expect(plain.disabled).toBe(true);
    expect(plain.getAttribute("aria-disabled")).toBeNull();
    expect(plain.getAttribute("data-disabled")).toBe("");

    rerender(
      <Button disabled focusableWhenDisabled>
        保存
      </Button>,
    );
    const held = screen.getByRole<HTMLButtonElement>("button", { name: "保存" });
    expect(held.disabled).toBe(false);
    expect(held.getAttribute("aria-disabled")).toBe("true");
    expect(held.getAttribute("data-disabled")).toBe("");
    // 禁用视觉挂在同一元素上：recipe 的 `disabled: true` 变体类（focusableWhenDisabled 没有原生 disabled 可挡）。
    expect(held.className).toContain(buttonRecipe.classNames.base);
    expect(held.className).toContain(buttonRecipe.classNames.variants.disabled.true ?? "");
  });

  test("props 变了（disabled / type）属性跟着变；ref 落到原生按钮上", () => {
    const anchor = createRef<HTMLButtonElement>();
    const { rerender } = render(<Button ref={anchor}>下一步</Button>);
    const button = screen.getByRole("button", { name: "下一步" });
    expect(anchor.current).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBeNull();

    rerender(
      <Button ref={anchor} type="submit" disabled>
        下一步
      </Button>,
    );
    expect(button.getAttribute("type")).toBe("submit");
    expect(button.getAttribute("disabled")).not.toBeNull();

    rerender(<Button ref={anchor}>下一步</Button>);
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("disabled")).toBeNull();
  });
});
