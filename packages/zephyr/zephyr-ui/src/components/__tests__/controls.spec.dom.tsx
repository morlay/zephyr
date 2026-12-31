// 自有控件：图标按钮（无文字、无障碍名、ref 落到真按钮）与按钮文字不换行。
//
// 盯的接缝是**控件的输入输出**；样式几何归各控件自己的样式对象，这里只钉住它的关键数值。

import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { createRef } from "react";
import { buttonRecipe } from "../components/Button.css.ts";
import { Button } from "../components/Button.tsx";
import { iconButtonRecipe } from "../components/IconButton.css.ts";
import { IconButton } from "../components/IconButton.tsx";
import { ListRowButton } from "../components/ListRowButton.tsx";
import { seatButtonRecipe } from "../components/SeatButton.css.ts";
import { SeatButton } from "../components/SeatButton.tsx";
import { MultilineField } from "../components/MultilineField.tsx";
import { Tabs } from "../components/Tabs.tsx";

describe("图标按钮", () => {
  test("没有文字，名字走无障碍名；它只服务对话动作行，没有形状 / 尺寸档位", () => {
    render(
      <IconButton label="删除模式 编码模式">
        <span data-testid="glyph" />
      </IconButton>,
    );

    const button = screen.getByRole("button", { name: "删除模式 编码模式" });
    expect(button.textContent).toBe("");
    expect(within(button).getByTestId("glyph")).toBeTruthy();
    expect(button.getAttribute("type")).toBe("button");
    // 外观（跟上游 `.action` 的那套几何与色阶）归 `IconButton.css.ts` 的 recipe：这里只认它带上了那个类。
    expect(button.className).toContain(iconButtonRecipe.classNames.base);
  });

  // 转出 ref 是它的契约：动作行把两个按钮包在 `Tooltip` 里，而 `Tooltip` 靠挂 ref 找锚点 —— 函数组件
  // 吞掉 ref 的话气泡永远不出现，且是静默的（没有报错，只是"点了没反应"）。
  test("ref 落到那个真按钮上（Tooltip 的锚点就是它）", () => {
    const anchor = createRef<HTMLButtonElement>();
    render(
      <IconButton ref={anchor} label="重试">
        <span />
      </IconButton>,
    );

    expect(anchor.current).toBe(screen.getByRole("button", { name: "重试" }));
  });

  // 禁用有两种落点（`@ui-sdk/core` 的 `buttonElementAttrs`）：普通 `disabled` 落原生属性；
  // `focusableWhenDisabled` 只落 `aria-disabled`。IconButton 的禁用视觉吃 ui-sdk 的 `disabled` state 变体（与同包 Button 同口径）。
  test("禁用两种落点：普通 disabled 是原生属性，focusableWhenDisabled 只落 aria-disabled", () => {
    const { rerender } = render(
      <IconButton disabled label="删除">
        <span />
      </IconButton>,
    );
    const plain = screen.getByRole<HTMLButtonElement>("button", { name: "删除" });
    expect(plain.disabled).toBe(true);
    expect(plain.getAttribute("aria-disabled")).toBeNull();
    expect(plain.className).toContain(iconButtonRecipe.classNames.base);
    expect(plain.className).toContain(iconButtonRecipe.classNames.variants.disabled.true ?? "");

    rerender(
      <IconButton disabled focusableWhenDisabled label="删除">
        <span />
      </IconButton>,
    );
    const held = screen.getByRole<HTMLButtonElement>("button", { name: "删除" });
    expect(held.disabled).toBe(false);
    expect(held.getAttribute("aria-disabled")).toBe("true");
    expect(held.className).toContain(iconButtonRecipe.classNames.base);
    expect(held.className).toContain(iconButtonRecipe.classNames.variants.disabled.true ?? "");
  });
});

describe("座位按钮", () => {
  test("禁用两种落点：普通 disabled 落原生属性，focusableWhenDisabled 只落 aria-disabled（禁用视觉挂在同一个元素上）", () => {
    const { rerender } = render(<SeatButton icon={<span />} label="编码模式" disabled />);
    const plain = screen.getByRole<HTMLButtonElement>("button", { name: "编码模式" });
    expect(plain.disabled).toBe(true);
    expect(plain.getAttribute("aria-disabled")).toBeNull();
    expect(plain.getAttribute("data-disabled")).toBe("");
    // 禁用视觉归 `SeatButton.css.ts` 的 recipe：两种禁用落点都吃同一个 `disabled: true` 变体。
    expect(plain.className).toContain(seatButtonRecipe.classNames.base);
    expect(plain.className).toContain(seatButtonRecipe.classNames.variants.disabled.true ?? "");

    rerender(<SeatButton icon={<span />} label="编码模式" disabled focusableWhenDisabled />);
    const held = screen.getByRole<HTMLButtonElement>("button", { name: "编码模式" });
    expect(held.disabled).toBe(false);
    expect(held.getAttribute("aria-disabled")).toBe("true");
    expect(held.getAttribute("data-disabled")).toBe("");
    expect(held.className).toContain(seatButtonRecipe.classNames.base);
    expect(held.className).toContain(seatButtonRecipe.classNames.variants.disabled.true ?? "");
  });
});

describe("内容组件的身份标记", () => {
  test("每个控件都带稳定的 `data-role`（供样式 / 测试 / 自动化定位）", () => {
    render(
      <>
        <Button variant="outline">添加</Button>
        <IconButton label="删除">
          <span />
        </IconButton>
        <MultilineField aria-label="提示词" />
        <Tabs
          label="视图"
          value="chat"
          tabs={[{ value: "chat", label: "对话" }]}
          onChange={() => {}}
        />
        <ListRowButton>子智能体</ListRowButton>
      </>,
    );

    expect(screen.getByRole("button", { name: "添加" }).getAttribute("data-role")).toBe("button");
    expect(screen.getByRole("button", { name: "删除" }).getAttribute("data-role")).toBe(
      "icon-button",
    );
    expect(screen.getByLabelText("提示词").getAttribute("data-role")).toBe("multiline-field");
    expect(screen.getByRole("tablist", { name: "视图" }).getAttribute("data-role")).toBe("tablist");
    expect(screen.getByRole("tab", { name: "对话" }).getAttribute("data-role")).toBe("tab");
    expect(screen.getByRole("button", { name: "子智能体" }).getAttribute("data-role")).toBe(
      "row-button",
    );
  });
});

describe("按钮", () => {
  test("文字不换行：本包取到的按钮带那条修饰", () => {
    render(<Button variant="outline">添加</Button>);

    const button = screen.getByRole("button", { name: "添加" });
    expect(button.textContent).toBe("添加");
    expect(button.className).toContain(buttonRecipe.classNames.base);
  });
});
