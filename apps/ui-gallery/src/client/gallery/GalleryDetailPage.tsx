// 组件详情（`/components/{name}`）：一件组件的完整状态矩阵（渲染它在 `__examples__` 里的示例）。
//
// `{name}` 是地址段（kebab，如 `toggle-group`）：每次 `Router` 变化都重读 `match().params.name`——
// 从 `/components/button` 换到 `/components/select` 时 `main` 的键是同一个（座位不会重挂），页面必须跟着地址重渲染。
// 未知的 name 给「未找到」与回目录入口（宽松路由：地址保留，不静默改写）。
import type { ReactNode } from "react";
import { Button, Row, Stack, Text } from "@morlay/zephyr-ui";
import { galleryCatalog, galleryEntryOfSlug } from "./catalog.ts";
import { GalleryShell, useGalleryMatch, type GalleryPageProps } from "./GalleryShell.tsx";

/**
 * 画一件组件的详情页（状态矩阵）或「未找到」。
 * @param props - 主题服务与路由行的对外面。
 * @returns 整页。
 */
export function GalleryDetailPage({ theme, router }: GalleryPageProps): ReactNode {
  const match = useGalleryMatch(router);
  const slug = match?.params.name;
  const entry = slug === undefined ? undefined : galleryEntryOfSlug(slug);
  const catalog = galleryCatalog();
  const categoryTitle =
    entry === undefined
      ? undefined
      : catalog.groups.find((group) => group.id === entry.category)?.title;
  const example = entry === undefined ? undefined : catalog.examples.get(entry.name);
  const backToCatalog = (): void => {
    router.push("/components");
  };
  return (
    <GalleryShell
      theme={theme}
      router={router}
      page="detail"
      title={entry === undefined ? "未找到组件" : entry.name}
      description={
        entry === undefined
          ? undefined
          : `分类：${categoryTitle ?? entry.category} · 地址段：${entry.slug}`
      }
      breadcrumb={
        <Text size="sm" tone="secondary">
          {entry === undefined ? `组件目录 / ${slug ?? "?"}` : `组件目录 / ${entry.name}`}
        </Text>
      }
    >
      <Stack gap={12}>
        {entry === undefined ? (
          <Stack gap={12} boxed pad="card" data-role="gallery-not-found">
            <Text size="md" weight="medium">
              {`未找到组件「${slug ?? "?"}」`}
            </Text>
            <Text size="sm" tone="secondary">
              目录里没有这个地址段。回组件目录挑一件，或者从首页的场景入口进。
            </Text>
            <Row gap={8} align="center">
              <Button variant="primary" onClick={backToCatalog}>
                回到组件目录
              </Button>
            </Row>
          </Stack>
        ) : example === undefined ? (
          <Stack gap={12} boxed pad="card" data-role="gallery-uncovered-demo">
            <Text size="md" weight="medium">
              这件组件还没有状态矩阵
            </Text>
            <Text size="sm" tone="secondary">
              请在它旁边的 `__examples__/` 里补一份示例，再回这一页看。
            </Text>
            <Row gap={8} align="center">
              <Button variant="primary" onClick={backToCatalog}>
                回到组件目录
              </Button>
            </Row>
          </Stack>
        ) : (
          example()
        )}
      </Stack>
    </GalleryShell>
  );
}
