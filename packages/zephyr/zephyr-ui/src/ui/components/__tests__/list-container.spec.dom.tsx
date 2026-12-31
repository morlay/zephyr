// 列表页骨架的渲染：固定顶区 / 唯一滚动区（装状态态或列表） / 固定底区按顺序摆，
// 没给的块不画空壳；状态态有值时只画它（不画列表）；根的身份位可换、其余属性摊到根元素。

import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { ListContainer } from "../ListContainer.tsx";

/** 取一个**必须存在**的元素（缺了当场报，不把断言写成对 `null` 的空断言）。 */
function elementOf(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLElement)) throw new Error(`missing ${selector}`);
  return element;
}

describe("列表页骨架", () => {
  test("结构：顶区 → 滚动区（列表） → 底区，顺序与身份位都在", () => {
    const { container } = render(
      <ListContainer
        header={<div data-testid="head">工具行</div>}
        footer={<div data-testid="foot">分页</div>}
      >
        <div data-testid="rows">列表</div>
      </ListContainer>,
    );
    const root = elementOf(container, '[data-role="list-container"]');
    expect([...root.children].map((node) => node.getAttribute("data-role"))).toEqual([
      "list-header",
      "list-scroll",
      "list-footer",
    ]);
    expect(elementOf(root, '[data-role="list-header"]').textContent).toBe("工具行");
    const scroll = elementOf(root, '[data-role="list-scroll"]');
    expect(scroll.textContent).toBe("列表");
    expect(scroll.querySelector('[data-testid="rows"]')).not.toBeNull();
    expect(elementOf(root, '[data-role="list-footer"]').textContent).toBe("分页");
    // 顶区与底区不在滚动区里（不随列表滚）。
    expect(scroll.querySelector('[data-role="list-header"]')).toBeNull();
    expect(scroll.querySelector('[data-role="list-footer"]')).toBeNull();
  });

  test("状态态：给了只画状态（居中一格），不画列表", () => {
    const { container } = render(
      <ListContainer status={<p>暂无会话</p>}>
        <div data-testid="rows">列表</div>
      </ListContainer>,
    );
    const scroll = elementOf(container, '[data-role="list-scroll"]');
    const status = elementOf(scroll, '[data-role="list-status"]');
    expect(status.textContent).toBe("暂无会话");
    expect(scroll.textContent).toBe("暂无会话");
    expect(container.querySelector('[data-testid="rows"]')).toBeNull();
  });

  test("状态态是空值（null / undefined）时不画那一格，照常画列表", () => {
    const { container } = render(
      <ListContainer status={null}>
        <div data-testid="rows">列表</div>
      </ListContainer>,
    );
    expect(container.querySelector('[data-role="list-status"]')).toBeNull();
    expect(elementOf(container, '[data-role="list-scroll"]').textContent).toBe("列表");
  });

  test("没给顶区 / 底区就不画空壳（根下只有滚动区）", () => {
    const { container } = render(
      <ListContainer>
        <span>列表</span>
      </ListContainer>,
    );
    const root = elementOf(container, '[data-role="list-container"]');
    expect(root.querySelector('[data-role="list-header"]')).toBeNull();
    expect(root.querySelector('[data-role="list-footer"]')).toBeNull();
    expect([...root.children].map((node) => node.getAttribute("data-role"))).toEqual([
      "list-scroll",
    ]);
  });

  test("根的身份位可换，其余属性与 className 摊到根元素", () => {
    const { container } = render(
      <ListContainer
        data-role="conversation-list"
        data-list=""
        data-search-stage="contains"
        aria-busy="true"
        className="extra"
      >
        列表
      </ListContainer>,
    );
    const root = elementOf(container, '[data-role="conversation-list"]');
    expect(container.querySelector('[data-role="list-container"]')).toBeNull();
    expect(root.getAttribute("data-list")).toBe("");
    expect(root.getAttribute("data-search-stage")).toBe("contains");
    expect(root.getAttribute("aria-busy")).toBe("true");
    // 根自己那一格类还在，调用方的类叠上（空类名不上 DOM）。
    expect(root.className.split(" ")).toHaveLength(2);
    expect(root.className.split(" ")).toContain("extra");
    // 滚动区是骨架自己的，不吞调用方给的属性。
    expect(root.querySelector('[data-role="list-scroll"]')?.hasAttribute("data-list")).toBe(false);
  });
});
