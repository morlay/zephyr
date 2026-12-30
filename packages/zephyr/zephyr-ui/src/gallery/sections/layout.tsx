// 布局原语与页面容器的陈列数据：Stack / Row / Text 从布局 barrel 自动收集，
// PageLayout 是独立页面容器（来自 `ui/components/PageLayout.tsx`）。
import type { ReactNode } from "react";
import { Button, Spinner } from "../../components/components/index.ts";
import { Row, Stack, Text } from "../../components/layouts/index.ts";
import { PageLayout } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "../GalleryDemo.tsx";
import { galleryLayoutNames } from "../gallery-components.ts";
import css from "../gallery.module.css";

/** 页面容器名（不在组件 barrel 里：它是整页骨架，单独陈列）。 */
export const PAGE_LAYOUT_DEMO = "PageLayout";

/**
 * 布局原语那一段的陈列数据。
 * @returns 布局原语名 + PageLayout → 卡片。
 */
export function layoutDemos(): Readonly<Record<string, () => ReactNode>> {
  const demos: Record<string, () => ReactNode> = {
    Stack: () => (
      <GalleryDemo
        name="Stack"
        note="纵向列 + 间距档；boxed 卡片底座、pad 内距"
        states={["gap=8 / boxed / pad=card", "gap=4 / align=start"]}
      >
        <GalleryCell state="gap=8 / boxed / pad=card">
          <Stack gap={8} boxed pad="card" className={css.block}>
            <Text size="sm">第一项</Text>
            <Text size="sm">第二项</Text>
          </Stack>
        </GalleryCell>
        <GalleryCell state="gap=4 / align=start">
          <Stack gap={4} align="start">
            <Text size="sm" tone="secondary">
              说明文字
            </Text>
            <Button variant="outline" size="sm">
              动作
            </Button>
          </Stack>
        </GalleryCell>
      </GalleryDemo>
    ),

    Row: () => (
      <GalleryDemo
        name="Row"
        note="横向行 + 间距档 + 对齐 + 换行 + push"
        states={["gap=8 / align=center", "justify=between / wrap", "push"]}
      >
        <GalleryCell state="gap=8 / align=center">
          <Row gap={8} align="center">
            <Text size="sm">左列文本</Text>
            <Button variant="ghost" size="sm">
              次动作
            </Button>
          </Row>
        </GalleryCell>
        <GalleryCell state="justify=between / wrap">
          <Row gap={8} justify="between" wrap className={css.block}>
            <Text size="sm">标题行左侧</Text>
            <Text size="sm" tone="tertiary">
              右侧计数
            </Text>
          </Row>
        </GalleryCell>
        <GalleryCell state="push（推到行尾）">
          <Row gap={8} push>
            <Text size="sm">左</Text>
            <Button variant="outline" size="sm">
              推到行尾
            </Button>
          </Row>
        </GalleryCell>
      </GalleryDemo>
    ),

    Text: () => (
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
          <Text size="sm" truncate className={css.truncate}>
            一段很长很长很长的文本会被省略号截断
          </Text>
        </GalleryCell>
      </GalleryDemo>
    ),

    [PAGE_LAYOUT_DEMO]: () => (
      <GalleryDemo
        name={PAGE_LAYOUT_DEMO}
        note="独立页面容器：单列 / 两栏工作区（nav）/ 状态态（status）"
        states={["两栏工作区", "状态态"]}
      >
        <GalleryCell state="两栏工作区（nav + 内容列）">
          <div className={css.pageFrame}>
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
          <div className={css.pageFrame}>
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
    ),
  };
  // 布局原语清单是自动收集的（`components/layouts/index.ts`）：新原语没有 demo 时由调用方报「未陈列」。
  return Object.fromEntries(
    [...galleryLayoutNames(), PAGE_LAYOUT_DEMO].map((name) => [
      name,
      demos[name] ??
        (() => (
          <GalleryDemo name={name} states={["未写 demo"]}>
            <GalleryCell state="占位">
              <Text size="sm" tone="danger">
                这件布局原语还没有 demo。
              </Text>
            </GalleryCell>
          </GalleryDemo>
        )),
    ]),
  );
}
