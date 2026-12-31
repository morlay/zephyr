// 筛选器组：一行筛选项（`role="group"` + 无障碍名，`data-role="filters"`）。

import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Filters } from "../Filters.tsx";

describe("筛选器组", () => {
  test("角色与身份位：role=group + aria-label + data-role=filters，控件都在里面", () => {
    const { container } = render(
      <Filters label="筛选">
        <button type="button">时间</button>
        <button type="button">归档状态</button>
      </Filters>,
    );
    const group = container.querySelector('[data-role="filters"]');
    if (!(group instanceof HTMLElement)) throw new Error("缺 data-role=filters 的组");
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("筛选");
    expect([...group.children].map((node) => node.textContent)).toEqual(["时间", "归档状态"]);
  });

  test("根的身份位可换，className 摊到根元素", () => {
    const { container } = render(
      <Filters label="用法维度" data-role="usage-filters" className="extra">
        <span>控件</span>
      </Filters>,
    );
    const group = container.querySelector('[data-role="usage-filters"]');
    if (!(group instanceof HTMLElement)) throw new Error("缺 data-role=usage-filters 的组");
    expect(container.querySelector('[data-role="filters"]')).toBeNull();
    expect(group.getAttribute("aria-label")).toBe("用法维度");
    expect(group.className.split(" ")).toHaveLength(2);
  });
});
