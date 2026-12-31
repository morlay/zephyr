// 渲染层 + 行为：视图 tab 行的 data-role、选中的 aria-selected 唯一、点击与方向键触发回调。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { tabsRecipe, tabsTabLabelStyle } from "../Tabs.css.ts";
import { Tabs, TabsPanel } from "../Tabs.tsx";

const TABS = [
  { value: "chat", label: "对话" },
  { value: "trajectory", label: "轨迹" },
  { value: "diff", label: "改动", disabled: true },
] as const;

describe("视图 tab 行渲染层", () => {
  test("画 tablist 与 tab：data-role、无障碍名、选中的那一格唯一、类名", () => {
    render(<Tabs label="视图" value="chat" tabs={TABS} onChange={() => {}} />);
    const list = screen.getByRole("tablist", { name: "视图" });
    expect(list.getAttribute("data-role")).toBe("tablist");
    expect(list.className).toContain(tabsRecipe().list);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.getAttribute("data-role"))).toEqual(["tab", "tab", "tab"]);
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    // roving tabindex：只有选中格拿 0（行为层与 parts 同一口径）。
    expect(tabs.map((tab) => tab.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    // 禁用的 tab 仍可聚焦（tabs pattern）：落成 aria-disabled，不是原生 disabled。
    const denied = screen.getByRole<HTMLButtonElement>("tab", { name: "改动" });
    expect(denied.getAttribute("aria-disabled")).toBe("true");
    expect(denied.hasAttribute("data-disabled")).toBe(true);
    expect(denied.disabled).toBe(false);
    const root = list.closest("[data-role='tabs']");
    expect(root).toBeTruthy();
    // 选中格挂 `selected: true` 变体的 tab 类（ui-sdk tabs 的 part state），未选中格只有 base。
    expect(tabs[0]?.className).toContain(tabsRecipe({ selected: true }).tab);
    expect(tabs[1]?.className).not.toContain(tabsRecipe({ selected: true }).tab);
    expect(tabs[0]?.querySelector("span")?.className).toContain(tabsTabLabelStyle);
  });

  test("点另一格请求那一格；点已选中的格与禁用的格不回调", () => {
    const seen: string[] = [];
    render(
      <Tabs
        label="视图"
        value="chat"
        tabs={TABS}
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: "对话" }));
    fireEvent.click(screen.getByRole("tab", { name: "改动" }));
    fireEvent.click(screen.getByRole("tab", { name: "轨迹" }));
    expect(seen).toEqual(["trajectory"]);
  });

  test("方向键从选中格往右一格请求下一个可用值", () => {
    const seen: string[] = [];
    render(
      <Tabs
        label="视图"
        value="chat"
        tabs={TABS}
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const selected = screen.getByRole("tab", { name: "对话" });
    selected.focus();
    expect(document.activeElement).toBe(selected);
    fireEvent.keyDown(selected, { key: "ArrowRight" });
    expect(seen).toEqual(["trajectory"]);
  });

  test("可选面板：只有选中格那一块出现，带 data-role=tab-panel", () => {
    const { rerender } = render(
      <Tabs label="视图" value="chat" tabs={TABS} onChange={() => {}}>
        <TabsPanel value="chat">对话正文</TabsPanel>
        <TabsPanel value="trajectory">轨迹正文</TabsPanel>
      </Tabs>,
    );
    const panel = screen.getByText("对话正文");
    expect(panel.getAttribute("data-role")).toBe("tab-panel");
    expect(screen.queryByText("轨迹正文")).toBeNull();

    rerender(
      <Tabs label="视图" value="trajectory" tabs={TABS} onChange={() => {}}>
        <TabsPanel value="chat">对话正文</TabsPanel>
        <TabsPanel value="trajectory">轨迹正文</TabsPanel>
      </Tabs>,
    );
    expect(screen.getByText("轨迹正文").getAttribute("data-role")).toBe("tab-panel");
    expect(screen.queryByText("对话正文")).toBeNull();
  });
});
