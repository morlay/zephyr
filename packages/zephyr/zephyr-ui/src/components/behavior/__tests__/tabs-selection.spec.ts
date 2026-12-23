// 行为层（node）：tab 行的选中模型（aria-selected 唯一、roving tab stop、方向键与禁用）。不碰 DOM、不碰 React。

import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { tabsNextValue, tabsViewOf, type TabData } from "../tabs-selection.ts";

const TABS: readonly TabData[] = [
  { value: "chat" },
  { value: "trajectory", disabled: true },
  { value: "diff" },
];

describe("tab 行的选中模型", () => {
  test("选中的那一格唯一：aria-selected 只有一格 true，tab stop 落在选中格", () => {
    const view = tabsViewOf(TABS, "diff");
    expect(view.value).toBe("diff");
    expect(view.tabs.map((tab) => tab.attrs["aria-selected"])).toEqual(["false", "false", "true"]);
    expect(view.tabs.map((tab) => tab.attrs.tabIndex)).toEqual([-1, -1, 0]);
    expect(view.tabs.every((tab) => tab.attrs.role === "tab")).toBe(true);
  });

  test("值不在清单里或落在禁用格上时没有选中：tab stop 落在首个可用格", () => {
    const missing = tabsViewOf(TABS, "nope");
    expect(missing.value).toBeNull();
    expect(missing.tabs.some((tab) => tab.selected)).toBe(false);
    expect(missing.tabs.map((tab) => tab.attrs.tabIndex)).toEqual([0, -1, -1]);

    const denied = tabsViewOf(TABS, "trajectory");
    expect(denied.value).toBeNull();
    expect(denied.tabs.map((tab) => tab.attrs["aria-selected"])).toEqual([
      "false",
      "false",
      "false",
    ]);
  });

  test("禁用的格带 aria-disabled，可用的格不带", () => {
    const view = tabsViewOf(TABS, "chat");
    expect(view.tabs[1]?.attrs["aria-disabled"]).toBe("true");
    expect(view.tabs[0]?.attrs["aria-disabled"]).toBeUndefined();
    expect(view.tabs.map((tab) => tab.disabled)).toEqual([false, true, false]);
  });

  test("方向键跳过禁用格并绕回；按在禁用格或清单外的值上不动", () => {
    expect(tabsNextValue(TABS, "chat", { kind: "next" })).toBe("diff");
    expect(tabsNextValue(TABS, "diff", { kind: "next" })).toBe("chat");
    expect(tabsNextValue(TABS, "chat", { kind: "prev" })).toBe("diff");
    expect(tabsNextValue(TABS, "chat", { kind: "first" })).toBe("chat");
    expect(tabsNextValue(TABS, "chat", { kind: "last" })).toBe("diff");
    expect(tabsNextValue(TABS, "chat", { kind: "press", value: "trajectory" })).toBe("chat");
    expect(tabsNextValue(TABS, "chat", { kind: "press", value: "diff" })).toBe("diff");
    expect(tabsNextValue(TABS, "chat", { kind: "press", value: "nope" })).toBe("chat");
  });

  test("没有选中时方向键从清单这一头起步：next 落到首个可用格，prev 落到末尾可用格", () => {
    expect(tabsNextValue(TABS, null, { kind: "next" })).toBe("chat");
    expect(tabsNextValue(TABS, null, { kind: "prev" })).toBe("diff");
  });

  test("全禁用或清单为空时怎么按都不动", () => {
    const allDenied: readonly TabData[] = [{ value: "a", disabled: true }];
    expect(tabsNextValue(allDenied, null, { kind: "next" })).toBeNull();
    expect(tabsNextValue([], "a", { kind: "first" })).toBeNull();
    expect(tabsNextValue([], null, { kind: "press", value: "a" })).toBeNull();
  });
});
