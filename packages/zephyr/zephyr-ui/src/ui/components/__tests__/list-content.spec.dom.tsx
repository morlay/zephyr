// 卡片内的内容区（`ListContainer` 的 `children`）：身份位 `data-role="list-content"`，内容原样装在里面。

import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { ListContent } from "../ListContent.tsx";

describe("卡片内容区", () => {
  test("身份位与内容：缺省 data-role=list-content，行都在里面", () => {
    const { container } = render(
      <ListContent>
        <div data-testid="row">行一</div>
      </ListContent>,
    );
    const root = container.querySelector('[data-role="list-content"]');
    if (!(root instanceof HTMLElement)) throw new Error("缺 data-role=list-content 的内容区");
    expect([...root.children].map((node) => node.textContent)).toEqual(["行一"]);
  });

  test("根的身份位可换，其余属性与 className 摊到根元素", () => {
    const { container } = render(
      <ListContent data-role="usage-content" data-usage-view="overview" className="extra">
        内容
      </ListContent>,
    );
    const root = container.querySelector('[data-role="usage-content"]');
    if (!(root instanceof HTMLElement)) throw new Error("缺 data-role=usage-content 的内容区");
    expect(container.querySelector('[data-role="list-content"]')).toBeNull();
    expect(root.getAttribute("data-usage-view")).toBe("overview");
    expect(root.className.split(" ")).toHaveLength(2);
    expect(root.textContent).toBe("内容");
  });
});
