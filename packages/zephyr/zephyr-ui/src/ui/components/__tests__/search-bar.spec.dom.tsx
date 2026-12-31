// 搜索条：框里是「标签 + 输入」（同一个框，顺序：标签在前），框外右侧挂动作；空的不画壳。

import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { SearchBar } from "../SearchBar.tsx";

/** 取一个**必须存在**的元素（缺了当场报，不把断言写成对 `null` 的空断言）。 */
function elementOf(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLElement)) throw new Error(`missing ${selector}`);
  return element;
}

describe("搜索条", () => {
  test("结构：标签与输入在同一个框里（标签在前），动作在框外右侧", () => {
    const { container } = render(
      <SearchBar
        tags={<span data-testid="tags">近 7 天</span>}
        actions={<button type="button">筛选</button>}
      >
        <input data-testid="input" aria-label="搜索" />
      </SearchBar>,
    );
    const root = elementOf(container, '[data-role="search-bar"]');
    const box = elementOf(root, '[data-role="search-box"]');
    expect(box.textContent).toContain("近 7 天");
    // 标签在前、输入在后（同一个框）。
    expect([...box.children].map((node) => node.getAttribute("data-testid"))).toEqual([
      "tags",
      "input",
    ]);
    const actions = elementOf(root, '[data-role="search-actions"]');
    expect(actions.textContent).toBe("筛选");
    expect(box.contains(actions)).toBe(false);
    expect([...root.children].map((node) => node.getAttribute("data-role"))).toEqual([
      "search-box",
      "search-actions",
    ]);
  });

  test("空的不画壳：没有标签也没有输入时不画框；没有动作时不画动作格", () => {
    const bare = render(<SearchBar actions={<button type="button">筛选</button>} />);
    expect(bare.container.querySelector('[data-role="search-box"]')).toBeNull();
    expect(bare.container.querySelector('[data-role="search-actions"]')).not.toBeNull();
    bare.unmount();

    const boxed = render(
      <SearchBar>
        <input aria-label="搜索" />
      </SearchBar>,
    );
    expect(boxed.container.querySelector('[data-role="search-box"]')).not.toBeNull();
    expect(boxed.container.querySelector('[data-role="search-actions"]')).toBeNull();
  });

  test("根的身份位可换，其余属性与 className 摊到根元素", () => {
    const { container } = render(
      <SearchBar data-role="conversation-search" data-search="" className="extra">
        <input aria-label="搜索" />
      </SearchBar>,
    );
    const root = elementOf(container, '[data-role="conversation-search"]');
    expect(container.querySelector('[data-role="search-bar"]')).toBeNull();
    expect(root.getAttribute("data-search")).toBe("");
    expect(root.className.split(" ")).toHaveLength(2);
    expect(root.className.split(" ")).toContain("extra");
  });
});
