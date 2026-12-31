// Button 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import type { ReactNode } from "react";
import { Button } from "@morlay/zephyr-ui";
import { Search } from "lucide-react";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

const PENDING_MS = 1500;

function pending(): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, PENDING_MS);
  });
}

export const meta = {
  description: "按钮：变体 / 尺寸 / 语气三档，悬停、聚焦、pending 与禁用态齐全",
};

/**
 * Button 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="Button"
      note="variant × size × tone；hover / focus-visible 直接操作"
      states={["hover（悬停）", "focus-visible（Tab 聚焦）", "pending（点击触发）"]}
    >
      <GalleryCell state="default（四档 variant）">
        <Button variant="primary">主要</Button>
        <Button variant="ghost">幽灵</Button>
        <Button variant="outline">描边</Button>
        <Button variant="toolbar">工具条</Button>
      </GalleryCell>
      <GalleryCell state="size=sm / 带图标">
        <Button variant="primary" size="sm">
          小号
        </Button>
        <Button
          variant="outline"
          size="sm"
          icon={<Search size={16} strokeWidth={1.5} aria-hidden="true" />}
        >
          带图标
        </Button>
      </GalleryCell>
      <GalleryCell state="tone=danger">
        <Button variant="primary" tone="danger">
          删除
        </Button>
        <Button variant="ghost" tone="danger">
          移除
        </Button>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Button variant="primary" disabled>
          禁用
        </Button>
        <Button variant="outline" disabled>
          禁用
        </Button>
      </GalleryCell>
      <GalleryCell state="aria-disabled（focusableWhenDisabled）">
        <Button variant="primary" disabled focusableWhenDisabled>
          可聚焦禁用
        </Button>
        <Button variant="outline" disabled focusableWhenDisabled>
          可聚焦禁用
        </Button>
      </GalleryCell>
      <GalleryCell state="pending（点击后 1.5 秒）">
        <Button variant="primary" onClick={pending}>
          点击进入 pending
        </Button>
      </GalleryCell>
    </GalleryDemo>
  );
};
