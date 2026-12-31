// 生效筛选的标签组：每项一枚小胶囊 + 一枚可移除的 x（无障碍名可本地化）；没有标签时整组不画。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { vi } from "vitest";
import { FilteredTags } from "../FilteredTags.tsx";

/** 取一个**必须存在**的元素（缺了当场报）。 */
function elementOf(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLElement)) throw new Error(`missing ${selector}`);
  return element;
}

describe("生效筛选的标签组", () => {
  test("items 空就整组不画", () => {
    const { container } = render(<FilteredTags items={[]} />);
    expect(container.firstChild).toBeNull();
    expect(container.querySelector('[data-role="filtered-tags"]')).toBeNull();
  });

  test("每项一枚胶囊（文案 + 身份位），点 x 调那一项的移除回调", () => {
    const removed = vi.fn();
    const { container } = render(
      <FilteredTags
        label="生效筛选"
        items={[
          {
            key: "time",
            label: "近 7 天",
            onRemove: removed,
            removeLabel: "移除 近 7 天",
          },
          { key: "archived", label: "仅已归档" },
        ]}
      />,
    );
    const group = elementOf(container, '[data-role="filtered-tags"]');
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("生效筛选");
    const tags = [...group.querySelectorAll('[data-role="filtered-tag"]')];
    expect(tags.map((node) => node.getAttribute("data-tag"))).toEqual(["time", "archived"]);
    expect(tags[0]?.textContent).toContain("近 7 天");
    // 只读的那一项没有 x。
    expect(tags[1]?.querySelector('[data-role="filtered-tag-remove"]')).toBeNull();

    const remove = screen.getByRole("button", { name: "移除 近 7 天" });
    fireEvent.click(remove);
    expect(removed).toHaveBeenCalledTimes(1);
  });

  test("没给 removeLabel 时 x 的无障碍名退回文案；没给整组 label 时不挂 group", () => {
    const removed = vi.fn();
    const { container } = render(
      <FilteredTags items={[{ key: "subagents", label: "显示子代理会话", onRemove: removed }]} />,
    );
    const group = elementOf(container, '[data-role="filtered-tags"]');
    expect(group.hasAttribute("role")).toBe(false);
    expect(group.hasAttribute("aria-label")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "显示子代理会话" }));
    expect(removed).toHaveBeenCalledTimes(1);
  });

  test("根的身份位可换，className 摊到根元素", () => {
    const { container } = render(
      <FilteredTags
        data-role="active-filters"
        className="extra"
        items={[{ key: "a", label: "甲" }]}
      />,
    );
    const root = elementOf(container, '[data-role="active-filters"]');
    expect(container.querySelector('[data-role="filtered-tags"]')).toBeNull();
    expect(root.className.split(" ")).toHaveLength(2);
  });
});
