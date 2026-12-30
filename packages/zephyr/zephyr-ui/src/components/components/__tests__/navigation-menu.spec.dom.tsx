// 渲染层 + 行为：导航菜单的 `data-role`、无障碍名、展开面板与当前页。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { NavigationMenu, type NavigationMenuSection } from "../NavigationMenu.tsx";

const SECTIONS: readonly NavigationMenuSection[] = [
  {
    value: "guides",
    label: "指南",
    links: [
      { value: "intro", label: "介绍", href: "/docs/intro", description: "从零开始" },
      { value: "styling", label: "样式", href: "/docs/styling" },
    ],
  },
  { value: "reference", label: "参考", links: [{ value: "api", label: "API", href: "/api" }] },
];

describe("导航菜单渲染层", () => {
  test("根是 nav：无障碍名 + data-role=navigation-menu；每个分组一个 data-role=navigation-menu-trigger", () => {
    render(<NavigationMenu label="文档" sections={SECTIONS} />);
    const root = screen.getByRole("navigation", { name: "文档" });
    expect(root.getAttribute("data-role")).toBe("navigation-menu");
    const triggers = document.querySelectorAll("[data-role='navigation-menu-trigger']");
    expect(triggers.length).toBe(2);
    expect(triggers[0]?.textContent).toBe("指南");
  });

  test("点触发器展开面板：链接落地、data-role 与当前页的 aria-current", () => {
    render(<NavigationMenu label="文档" sections={SECTIONS} currentHref="/docs/intro" />);
    const trigger = screen.getByRole("button", { name: /指南/u });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const links = document.querySelectorAll("[data-role='navigation-menu-link']");
    expect(links.length).toBe(2);
    expect(screen.getByRole("link", { name: /介绍/u }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /样式/u }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByText("从零开始")).toBeTruthy();
  });

  test("按 Escape 收起面板（键盘归 ui-sdk）", () => {
    render(<NavigationMenu label="文档" sections={SECTIONS} />);
    const trigger = screen.getByRole("button", { name: /指南/u });
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });
});
