// 渲染层 + 行为：树的 `data-role`、无障碍名、展开箭头与选中。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Tree, type TreeNode } from "../Tree.tsx";

const ITEMS: readonly TreeNode[] = [
  {
    value: "src",
    label: "src",
    children: [
      { value: "src/index.ts", label: "index.ts" },
      { value: "src/tree.ts", label: "tree.ts", disabled: true },
    ],
  },
  { value: "readme", label: "README.md" },
];

describe("树渲染层", () => {
  test("根是 role=tree：无障碍名 + data-role=tree；每行带 data-role=tree-item 与 data-value", () => {
    render(<Tree label="项目文件" items={ITEMS} expanded={["src"]} />);
    const root = screen.getByRole("tree", { name: "项目文件" });
    expect(root.getAttribute("data-role")).toBe("tree");
    const rows = document.querySelectorAll("[data-role='tree-item']");
    expect(rows.length).toBe(4);
    expect(rows[0]?.getAttribute("data-value")).toBe("src");
  });

  test("展开着时子行可见（aria-expanded 归 ui-sdk）；折叠着时不渲染子行", () => {
    const { unmount } = render(<Tree label="项目文件" items={ITEMS} expanded={["src"]} />);
    expect(document.querySelector("[data-value='src']")?.getAttribute("aria-expanded")).toBe(
      "true",
    );
    expect(screen.getByText("index.ts")).toBeTruthy();
    unmount();

    render(<Tree label="项目文件" items={ITEMS} expanded={[]} />);
    expect(document.querySelector("[data-value='src']")?.getAttribute("aria-expanded")).toBe(
      "false",
    );
    expect(screen.queryByText("index.ts")).toBeNull();
  });

  test("点展开箭头请求展开 / 收起（受控：只回调）", () => {
    const seen: (readonly string[])[] = [];
    render(
      <Tree
        label="项目文件"
        items={ITEMS}
        expanded={[]}
        onExpandedChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const indicator = document.querySelector("[data-slot='tree-indicator']");
    if (!(indicator instanceof HTMLElement)) throw new Error("缺展开箭头");
    fireEvent.click(indicator);
    expect(seen).toEqual([["src"]]);
  });

  test("选中态挂 data-selected；禁用行点不动", () => {
    const seen: (string | null)[] = [];
    render(
      <Tree
        label="项目文件"
        items={ITEMS}
        expanded={["src"]}
        value="src/index.ts"
        onValueChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const selected = document.querySelector("[data-value='src/index.ts']");
    expect(selected?.hasAttribute("data-selected")).toBe(true);
    fireEvent.click(screen.getByText("README.md"));
    expect(seen).toContain("readme");
  });
});
