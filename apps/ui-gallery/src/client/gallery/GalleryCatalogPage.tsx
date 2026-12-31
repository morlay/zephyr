// 组件目录（`/components`）：全部组件与布局原语的入口卡片（按大分类分组），点一张卡走 `Router.push('/components/<kebab>')`。
//
// 清单是自动收集的（`catalog.ts`：barrel 清单 × `__examples__` 的 glob）：新增组件没补 example 时这里画出
// 「未陈列」警示区，用例断言那个区为空。卡片上的一句话描述来自示例文件的 `meta.description`（缺就不画）。
import type { ReactNode } from "react";
import { Row, Text } from "@morlay/zephyr-ui";
import { UNCOVERED_GROUP, galleryCatalog } from "./catalog.ts";
import {
  followGalleryLink,
  GalleryShell,
  type GalleryPageProps,
  type GalleryTocItem,
} from "./GalleryShell.tsx";
import {
  cardDescriptionStyle,
  cardGridStyle,
  cardNameStyle,
  cardStyle,
  detailHeaderStyle,
  leadStyle,
  pageTitleStyle,
  sectionStyle,
  sectionTitleStyle,
} from "./gallery.css.ts";

/**
 * 画组件目录页（分组 + 卡片网格）。
 * @param props - 主题服务与路由行的对外面。
 * @returns 整页。
 */
export function GalleryCatalogPage({ theme, router }: GalleryPageProps): ReactNode {
  const catalog = galleryCatalog();
  const toc: readonly GalleryTocItem[] = catalog.groups.map((group) => ({
    id: `catalog-${group.id}`,
    title: group.id === UNCOVERED_GROUP ? "未陈列的组件" : group.title,
  }));
  return (
    <GalleryShell theme={theme} router={router} page="catalog" toc={toc}>
      <header className={detailHeaderStyle}>
        <h1 className={pageTitleStyle}>组件</h1>
        <p className={leadStyle}>
          {`自动收集的 ${String(catalog.entries.length)} 件组件与布局原语；点一张卡片进它的详情页看状态矩阵。`}
        </p>
      </header>
      {catalog.groups.map((group) =>
        group.id === UNCOVERED_GROUP ? (
          <section
            key={group.id}
            id={`catalog-${group.id}`}
            className={sectionStyle}
            data-role="gallery-uncovered"
            data-group={group.id}
          >
            <h2 className={sectionTitleStyle}>未陈列的组件</h2>
            <Text size="sm" tone="danger">
              新增组件后请在它旁边的 `__examples__/` 里补一份示例：
              {group.entries.map((entry) => entry.name).join("、")}
            </Text>
          </section>
        ) : (
          <section
            key={group.id}
            id={`catalog-${group.id}`}
            className={sectionStyle}
            data-role="gallery-catalog-group"
            data-group={group.id}
          >
            <Row gap={8} align="center">
              <h2 className={sectionTitleStyle}>{group.title}</h2>
              <Text size="xs" tone="tertiary">
                {`${String(group.entries.length)} 件`}
              </Text>
            </Row>
            <div className={cardGridStyle}>
              {group.entries.map((entry) => (
                <a
                  key={entry.name}
                  href={`/components/${entry.slug}`}
                  className={cardStyle}
                  data-role="gallery-catalog-entry"
                  data-component={entry.name}
                  data-slug={entry.slug}
                  onClick={(event) => {
                    followGalleryLink(event, `/components/${entry.slug}`, router);
                  }}
                >
                  <span className={cardNameStyle}>{entry.name}</span>
                  {entry.description === undefined ? null : (
                    <span className={cardDescriptionStyle}>{entry.description}</span>
                  )}
                </a>
              ))}
            </div>
          </section>
        ),
      )}
    </GalleryShell>
  );
}
