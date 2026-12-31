// Tree 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Tree, type TreeNode } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const TREE_ITEMS: readonly TreeNode[] = [
  {
    value: "src",
    label: "src",
    children: [
      { value: "src/index.ts", label: "index.ts" },
      {
        value: "src/components",
        label: "components",
        children: [{ value: "src/components/Button.tsx", label: "Button.tsx" }],
      },
    ],
  },
  { value: "readme", label: "README.md" },
  { value: "lock", label: "pnpm-lock.yaml（禁用）", disabled: true },
];

function TreeDemo(): ReactNode {
  const [expanded, setExpanded] = useState<readonly string[]>(["src"]);
  const [value, setValue] = useState<string | null>("src/index.ts");
  return (
    <GalleryDemo
      name="Tree"
      note="点展开箭头开合分支、点行选中；方向键走位归 ui-sdk"
      states={["expanded / collapsed", "selected", "disabled 行"]}
    >
      <GalleryCell state="可交互">
        <Tree
          label="项目文件"
          items={TREE_ITEMS}
          expanded={expanded}
          onExpandedChange={setExpanded}
          value={value}
          onValueChange={setValue}
        />
        <span data-role="gallery-echo">{value === null ? "未选" : `选中 ${value}`}</span>
      </GalleryCell>
      <GalleryCell state="disabled（整棵）">
        <Tree label="项目文件（禁用）" items={TREE_ITEMS} expanded={["src"]} disabled />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "文件树 / 层级树：可展开折叠的行，方向键在行间移动" };

/**
 * Tree 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <TreeDemo />;
};
