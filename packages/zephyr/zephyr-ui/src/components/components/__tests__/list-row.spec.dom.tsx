// 渲染层 + 行为：列表行的三槽、未读 / 选中 / 展开态、点击与键盘切换、正文只在展开时渲染。

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { listRowStyle } from "../ListRow.css.ts";
import { ListRow } from "../ListRow.tsx";

/** 按选择器取一个元素（取不到就抛出：用例里的定位失败要大声）。 */
function elementOf(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`没有元素 ${selector}`);
  return element;
}

describe("列表行渲染层", () => {
  test("不可展开：行头是静态容器（不是按钮），三槽都在，正文直接渲染", () => {
    render(
      <ListRow itemId="r-1" title="要发布吗？" summary="会话: s-1" meta="3 分钟前">
        正文
      </ListRow>,
    );
    const row = elementOf("[data-role='list-row']");
    expect(row.getAttribute("data-item")).toBe("r-1");
    expect(row.getAttribute("data-unread")).toBe("false");
    expect(row.getAttribute("data-selected")).toBe("false");
    expect(row.getAttribute("data-expanded")).toBeNull();
    expect(row.className).toContain(listRowStyle);
    expect(screen.queryByRole("button")).toBeNull();
    const head = row.querySelector("[data-role='list-row-head']");
    expect(head?.textContent).toBe("要发布吗？会话: s-13 分钟前");
    expect(row.querySelector("[data-role='list-row-body']")?.textContent).toBe("正文");
  });

  test("未读：落 data-unread，行首缺省画未读点（StateDot 的 warning 档，与侧栏「待回答」同一个）", () => {
    const { rerender } = render(<ListRow unread title="未读的那条" />);
    const row = elementOf("[data-role='list-row']");
    expect(row.getAttribute("data-unread")).toBe("true");
    const dot = row.querySelector("[data-role='unread-dot'] [data-role='state-dot']");
    expect(dot?.getAttribute("data-state")).toBe("warning");
    rerender(<ListRow unread leading={<span data-testid="glyph" />} title="未读的那条" />);
    expect(row.querySelector("[data-role='unread-dot']")).toBeNull();
    expect(screen.getByTestId("glyph")).toBeTruthy();
  });

  test("可展开：行头是按钮，点它回调 onToggle；aria-expanded 跟 expanded 走，收起时正文不渲染", () => {
    let calls = 0;
    const { rerender } = render(
      <ListRow
        expandable
        expanded={false}
        title="条目"
        onToggle={() => {
          calls += 1;
        }}
      >
        展开内容
      </ListRow>,
    );
    const head = screen.getByRole("button", { name: "条目" });
    expect(head.getAttribute("data-role")).toBe("list-row-head");
    expect(head.getAttribute("type")).toBe("button");
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("[data-role='list-row-body']")).toBeNull();
    expect(elementOf("[data-role='list-row']").getAttribute("data-expanded")).toBe("false");
    fireEvent.click(head);
    expect(calls).toBe(1);

    rerender(
      <ListRow expandable expanded title="条目">
        展开内容
      </ListRow>,
    );
    expect(screen.getByRole("button", { name: "条目" }).getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector("[data-role='list-row-body']")?.textContent).toBe("展开内容");
  });

  test("键盘触发：行头可聚焦，回车走同一个按下意图", async () => {
    let calls = 0;
    render(
      <ListRow
        expandable
        title="条目丁"
        onToggle={() => {
          calls += 1;
        }}
      />,
    );
    const head = screen.getByRole("button", { name: "条目丁" });
    head.focus();
    expect(document.activeElement).toBe(head);
    fireEvent.keyDown(head, { key: "Enter" });
    await act(async () => {
      fireEvent.click(head, { detail: 0 });
      fireEvent.keyUp(head, { key: "Enter" });
    });
    expect(calls).toBe(1);
  });
});
