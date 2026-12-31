// Text 的状态矩阵示例（布局原语的示例住在布局旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import type { ReactNode } from "react";
import { GalleryCell, GalleryDemo } from "./shared.tsx";
import { Text } from "@morlay/zephyr-ui";
import { truncateStyle } from "./shared.css.ts";

export const meta = { description: "文本档位：字号 / 颜色 / 字重 / 等宽 / 截断" };

/**
 * Text 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="Text"
      note="字号 / 颜色 / 字重 / 等宽 / 截断档位"
      states={["size", "tone", "weight / mono / truncate"]}
    >
      <GalleryCell state="size: xs / sm / md / base / lg">
        <Text size="xs">xs 11px</Text>
        <Text size="sm">sm 12px</Text>
        <Text size="md">md 13px</Text>
        <Text size="base">base 14px</Text>
        <Text size="lg">lg 16px</Text>
      </GalleryCell>
      <GalleryCell state="tone: primary / secondary / tertiary / danger">
        <Text size="sm" tone="primary">
          primary
        </Text>
        <Text size="sm" tone="secondary">
          secondary
        </Text>
        <Text size="sm" tone="tertiary">
          tertiary
        </Text>
        <Text size="sm" tone="danger">
          danger
        </Text>
      </GalleryCell>
      <GalleryCell state="weight / mono / truncate">
        <Text size="sm" weight="medium">
          medium
        </Text>
        <Text size="sm" weight="strong">
          strong
        </Text>
        <Text size="sm" mono>
          --dsw-alias-bg-base
        </Text>
        <Text size="sm" truncate className={truncateStyle}>
          一段很长很长很长的文本会被省略号截断
        </Text>
      </GalleryCell>
    </GalleryDemo>
  );
};
