// 自有控件：图标按钮（无文字、无障碍名、ref 落到真按钮）与按钮文字不换行。
//
// 盯的接缝是**控件的输入输出**；样式几何归各控件自己的样式对象，这里只钉住它的关键数值。

import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { createRef } from "react";
import iconCss from "../components/IconButton.module.css";
import buttonExtraCss from "../components/Button.extra.module.css";
import { Button } from "../components/Button.tsx";
import { IconButton } from "../components/IconButton.tsx";
import { ListRowButton } from "../components/ListRowButton.tsx";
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
    // 外观（跟上游 `.action` 的那套几何与色阶）归 `IconButton.module.css`：这里只认它带上了那个类。
    expect(button.className).toContain(iconCss.iconButton);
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
    expect(button.className).toContain(buttonExtraCss.label);
  });
});
