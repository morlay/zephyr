// 渲染层 + 行为：分页的 `data-role`、当前页、步进回调与两端的禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Pagination } from "../Pagination.tsx";

/** 受控的分页：当前页由本组件持有。 */
function Demo({
  initial = 1,
  pageCount = 5,
}: {
  readonly initial?: number;
  readonly pageCount?: number;
}) {
  const [page, setPage] = useState(initial);
  return (
    <Pagination
      page={page}
      pageCount={pageCount}
      label="结果分页"
      previousLabel="上一页"
      nextLabel="下一页"
      onChange={setPage}
    />
  );
}

describe("分页渲染层", () => {
  test("是 navigation 地标：页码 + 上一页 / 下一页，当前页 aria-current=page", () => {
    render(<Demo />);
    const nav = screen.getByRole("navigation", { name: "结果分页" });
    expect(nav.getAttribute("data-role")).toBe("pagination");
    expect(screen.getAllByRole("button", { name: /^[0-9]+$/u }).length).toBe(5);
    const current = nav.querySelector("[data-current]");
    expect(current?.textContent).toBe("1");
    expect(current?.getAttribute("aria-current")).toBe("page");
  });

  test("点下一页与某个页码都走 onChange", () => {
    render(<Demo />);
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    expect(screen.getByRole("button", { name: "2" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "1" }).getAttribute("aria-current")).toBeNull();
  });

  test("第一页的上一页 aria-disabled；页码多时中间出省略号", () => {
    const { unmount } = render(<Demo />);
    const previous = screen.getByRole("button", { name: "上一页" });
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    expect(previous.hasAttribute("data-disabled")).toBe(true);
    unmount();

    render(<Demo initial={5} pageCount={10} />);
    expect(document.querySelectorAll("[aria-hidden='true']").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "10" })).toBeTruthy();
  });

  test("整体禁用：每一项都 aria-disabled 且点不动", () => {
    let calls = 0;
    render(
      <Pagination
        page={3}
        pageCount={5}
        label="结果分页"
        previousLabel="上一页"
        nextLabel="下一页"
        disabled
        onChange={() => {
          calls += 1;
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    expect(calls).toBe(0);
    expect(screen.getByRole("button", { name: "4" }).getAttribute("aria-disabled")).toBe("true");
  });
});
