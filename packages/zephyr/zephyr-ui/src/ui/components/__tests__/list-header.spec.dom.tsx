// 列表头的一行（卡片浅灰头里）：左 `select`、右 `filters` + `actions`，`children` 另起一行；空的不画行。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { ListHeader } from "../ListHeader.tsx";

/** 取一个**必须存在**的元素（缺了当场报）。 */
function elementOf(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLElement)) throw new Error(`missing ${selector}`);
  return element;
}

describe("列表头", () => {
  test("结构：左 select、右 filters 再 actions（贴右），children 另起一行", () => {
    const { container } = render(
      <ListHeader
        select={<input type="checkbox" aria-label="全选本页" />}
        filters={<span data-testid="filters">筛选</span>}
        actions={<button type="button">排序</button>}
      >
        <div data-testid="bulk">已选 2 条</div>
      </ListHeader>,
    );
    const root = elementOf(container, '[data-role="list-header-row"]');
    const select = elementOf(root, '[data-role="list-header-select"]');
    const trailing = elementOf(root, '[data-role="list-header-trailing"]');
    // 左格在前、右组在后；右组里 filters 在 actions 之前。
    const leading = elementOf(root, '[data-role="list-header-leading"]');
    expect(leading.contains(select)).toBe(true);
    // 根是一列：第一行（无身份位）在前，`children` 那一行在后。
    expect([...root.children].map((node) => node.getAttribute("data-role"))).toEqual([
      null,
      "list-header-body",
    ]);
    expect(leading.parentElement?.contains(trailing)).toBe(true);
    expect(select.contains(screen.getByRole("checkbox", { name: "全选本页" }))).toBe(true);
    expect(trailing.contains(screen.getByTestId("filters"))).toBe(true);
    expect(trailing.textContent).toBe("筛选排序");
    expect(trailing.contains(select)).toBe(false);
    expect(
      select.compareDocumentPosition(trailing) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // children 那一行在第一行之后。
    const body = elementOf(root, '[data-role="list-header-body"]');
    expect(leading.parentElement?.nextElementSibling).toBe(body);
    expect(body.textContent).toBe("已选 2 条");
  });

  test("只有右侧那一组时也画（左格不画）；四样都没给时行不画、根仍在", () => {
    const onlyTrailing = render(<ListHeader filters={<span>筛选</span>} />);
    expect(onlyTrailing.container.querySelector('[data-role="list-header-select"]')).toBeNull();
    expect(onlyTrailing.container.querySelector('[data-role="list-header-leading"]')).toBeNull();
    expect(
      onlyTrailing.container.querySelector('[data-role="list-header-trailing"]'),
    ).not.toBeNull();
    onlyTrailing.unmount();

    const empty = render(<ListHeader />);
    const root = elementOf(empty.container, '[data-role="list-header-row"]');
    expect(root.children).toHaveLength(0);
    expect(empty.container.querySelector('[data-role="list-header-trailing"]')).toBeNull();
    expect(empty.container.querySelector('[data-role="list-header-body"]')).toBeNull();
  });

  test("左格也能放别的主内容（`leading`，如统计页的维度分段控件）：与 select 同格，右组仍贴右", () => {
    const { container } = render(
      <ListHeader
        leading={<span data-testid="leading">维度</span>}
        filters={<span data-testid="filters">筛选</span>}
      />,
    );
    const root = elementOf(container, '[data-role="list-header-row"]');
    const leadingCell = elementOf(root, '[data-role="list-header-leading"]');
    expect(leadingCell.contains(screen.getByTestId("leading"))).toBe(true);
    expect(root.querySelector('[data-role="list-header-select"]')).toBeNull();
    const trailing = elementOf(root, '[data-role="list-header-trailing"]');
    expect(trailing.contains(screen.getByTestId("filters"))).toBe(true);
    expect(
      leadingCell.compareDocumentPosition(trailing) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  test("根的身份位可换，className 摊到根元素", () => {
    const { container } = render(
      <ListHeader data-role="usage-header" className="extra" select={<span>全选</span>} />,
    );
    const root = elementOf(container, '[data-role="usage-header"]');
    expect(container.querySelector('[data-role="list-header-row"]')).toBeNull();
    expect(root.className.split(" ")).toHaveLength(2);
  });
});
