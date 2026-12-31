// NavigationMenu 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { NavigationMenu, type NavigationMenuSection } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const NAV_SECTIONS: readonly NavigationMenuSection[] = [
  {
    value: "guides",
    label: "指南",
    links: [
      { value: "intro", label: "介绍", href: "#intro", description: "从零开始" },
      { value: "styling", label: "样式", href: "#styling", description: "token 与 CSS Modules" },
    ],
  },
  {
    value: "reference",
    label: "参考",
    links: [{ value: "api", label: "API", href: "#api" }],
  },
];

function NavigationMenuDemo(): ReactNode {
  return (
    <GalleryDemo
      name="NavigationMenu"
      note="点触发器或悬停展开面板（Escape 收起）；当前页的链接挂 aria-current"
      states={["closed", "open（点击 / 悬停）", "current 链接"]}
    >
      <GalleryCell state="可交互">
        <NavigationMenu label="文档导航" sections={NAV_SECTIONS} currentHref="#intro" />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "导航菜单：一排触发器，每张面板里是一列跳转链接" };

/**
 * NavigationMenu 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <NavigationMenuDemo />;
};
