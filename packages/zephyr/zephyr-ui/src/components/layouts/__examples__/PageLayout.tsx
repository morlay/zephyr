// PageLayout 的状态矩阵示例（独立页面容器算布局类，示例与布局原语放一起）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import type { ReactNode } from "react";
import { Button, PageLayout, Spinner, Stack, Text } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

import { pageFrameStyle } from "./shared.css.ts";

export const meta = { description: "独立页面容器：页头 + 内容列 + 状态态的整页骨架" };

/**
 * PageLayout 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="PageLayout"
      note="独立页面容器：单列 / 两栏工作区（nav）/ 状态态（status）"
      states={["两栏工作区", "状态态"]}
    >
      <GalleryCell state="两栏工作区（nav + 内容列）">
        <div className={pageFrameStyle}>
          <PageLayout
            data-role="gallery-nested-page"
            title="页面标题"
            description="页面说明"
            actions={
              <Button variant="outline" size="sm">
                动作
              </Button>
            }
            nav={
              <Text size="sm" tone="secondary">
                导航列
              </Text>
            }
          >
            <Text size="md">内容列正文</Text>
          </PageLayout>
        </div>
      </GalleryCell>
      <GalleryCell state="状态态（status）">
        <div className={pageFrameStyle}>
          <PageLayout
            data-role="gallery-nested-page"
            status={
              <Stack gap={8} align="center">
                <Spinner label="正在加载页面" />
                <Text size="sm" tone="secondary">
                  加载中…
                </Text>
              </Stack>
            }
          />
        </div>
      </GalleryCell>
    </GalleryDemo>
  );
};
