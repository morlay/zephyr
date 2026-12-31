// 组件目录（`/components`）：全部组件的入口列表（按大分类），点一件走 `Router.push('/components/<kebab>')`。
//
// 清单是自动收集的（`catalog.ts`：barrel 清单 × `__examples__` 的 glob）：新增组件没补 example 时这里画出
// 「未陈列」警示区，用例断言那个区为空。
import type { ReactNode } from "react";
import { Button, Row, Stack, Text } from "@morlay/zephyr-ui";
import { UNCOVERED_GROUP, galleryCatalog } from "./catalog.ts";
import { GalleryShell, type GalleryPageProps } from "./GalleryShell.tsx";
import { catalogStyle, sectionStyle } from "./gallery.css.ts";

/**
 * 画组件目录页。
 * @param props - 主题服务与路由行的对外面。
 * @returns 整页。
 */
export function GalleryCatalogPage({ theme, router }: GalleryPageProps): ReactNode {
  const catalog = galleryCatalog();
  return (
    <GalleryShell
      theme={theme}
      router={router}
      page="catalog"
      title="组件目录"
      description={`自动收集的 ${String(catalog.entries.length)} 件组件与布局原语：点一件进它的详情页看状态矩阵。`}
    >
      <Stack gap={24}>
        {catalog.groups.map((group) =>
          group.id === UNCOVERED_GROUP ? (
            <section
              key={group.id}
              className={sectionStyle}
              data-role="gallery-uncovered"
              data-group={group.id}
            >
              <Text as="h2" size="lg" weight="medium" tone="danger">
                未陈列的组件
              </Text>
              <Text size="sm" tone="secondary">
                新增组件后请在它旁边的 `__examples__/` 里补一份示例：
                {group.entries.map((entry) => entry.name).join("、")}
              </Text>
            </section>
          ) : (
            <section
              key={group.id}
              className={sectionStyle}
              data-role="gallery-catalog-group"
              data-group={group.id}
            >
              <Row gap={8} align="center">
                <Text as="h2" size="lg" weight="medium">
                  {group.title}
                </Text>
                <Text size="xs" tone="tertiary">
                  {`${String(group.entries.length)} 件`}
                </Text>
              </Row>
              <div className={catalogStyle}>
                {group.entries.map((entry) => (
                  <span
                    key={entry.name}
                    data-role="gallery-catalog-entry"
                    data-component={entry.name}
                    data-slug={entry.slug}
                  >
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        router.push(`/components/${entry.slug}`);
                      }}
                    >
                      {entry.name}
                    </Button>
                  </span>
                ))}
              </div>
            </section>
          ),
        )}
      </Stack>
    </GalleryShell>
  );
}
