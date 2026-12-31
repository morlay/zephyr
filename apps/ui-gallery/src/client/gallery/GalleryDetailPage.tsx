// 组件详情（`/components/{name}`）：一件组件的文档页——面包屑 + h1 + 一句话描述 + meta、「示例」分节、
// 右侧本页目录与底部上下页（按同一分类的字母序相邻）。
//
// `{name}` 是地址段（kebab，如 `toggle-group`）：每次 `Router` 变化都重读 `match().params.name`——
// 从 `/components/button` 换到 `/components/select` 时 `main` 的键是同一个（座位不会重挂），页面必须跟着地址重渲染。
// 未知的 name 给「未找到」与回目录入口（宽松路由：地址保留，不静默改写）。
//
// 示例是**组件**（`GalleryExample`，内部可以有 hooks）：按 JSX 渲染并用 `key` 在换组件时整棵重建。
// 当普通函数调用会把示例的 hooks 记到本页头上——座位不重挂、只重渲染，hooks 数量 / 顺序一变 React 就抛
// 「Rendered more hooks than during the previous render」。
import { createElement, type ReactNode } from "react";
import { Button, Row, Stack, Text } from "@morlay/zephyr-ui";
import { galleryCatalog, galleryEntryOfSlug, galleryPagerOf } from "./catalog.ts";
import {
  followGalleryLink,
  GalleryShell,
  useGalleryMatch,
  type GalleryPageProps,
  type GalleryTocItem,
} from "./GalleryShell.tsx";
import {
  breadcrumbLinkStyle,
  breadcrumbSepStyle,
  breadcrumbStyle,
  detailHeaderStyle,
  leadStyle,
  metaStyle,
  pageTitleStyle,
  pagerDirectionStyle,
  pagerLinkStyle,
  pagerNameStyle,
  pagerNextStyle,
  pagerStyle,
  sectionStyle,
  sectionTitleStyle,
} from "./gallery.css.ts";

/**
 * 画一件组件的详情页（示例 + 上下页）或「未找到」。
 * @param props - 主题服务与路由行的对外面。
 * @returns 整页。
 */
export function GalleryDetailPage({ theme, router }: GalleryPageProps): ReactNode {
  const match = useGalleryMatch(router);
  const slug = match?.params.name;
  const catalog = galleryCatalog();
  const entry = slug === undefined ? undefined : galleryEntryOfSlug(slug);
  const Example = entry === undefined ? undefined : catalog.examples.get(entry.name);
  const categoryTitle =
    entry === undefined
      ? undefined
      : catalog.groups.find((group) => group.id === entry.category)?.title;
  const pager = slug === undefined ? undefined : galleryPagerOf(slug);
  const previous = pager?.previous;
  const next = pager?.next;
  // 这一页的分节就是「示例」一节；没示例（未找到 / 未陈列）时不造空节、也不画 TOC。
  const toc: readonly GalleryTocItem[] =
    Example === undefined ? [] : [{ id: "example", title: "示例" }];
  const backToCatalog = (): void => {
    router.push("/components");
  };
  return (
    <GalleryShell theme={theme} router={router} page="detail" toc={toc}>
      <header className={detailHeaderStyle}>
        <div className={breadcrumbStyle} data-role="gallery-breadcrumb">
          <a
            className={breadcrumbLinkStyle}
            href="/components"
            onClick={(event) => {
              followGalleryLink(event, "/components", router);
            }}
          >
            组件
          </a>
          <span className={breadcrumbSepStyle}>/</span>
          <span>{entry === undefined ? (slug ?? "?") : entry.name}</span>
        </div>
        <h1 className={pageTitleStyle} data-role="page-title">
          {entry === undefined ? "未找到组件" : entry.name}
        </h1>
        {entry?.description === undefined ? null : <p className={leadStyle}>{entry.description}</p>}
        <p className={metaStyle}>
          {entry === undefined
            ? `地址段：${slug ?? "?"}`
            : `分类：${categoryTitle ?? entry.category} · 地址段：${entry.slug}`}
        </p>
      </header>

      {entry === undefined ? (
        <Stack gap={12} boxed pad="card" data-role="gallery-not-found">
          <Text size="md" weight="medium">
            {`未找到组件「${slug ?? "?"}」`}
          </Text>
          <Text size="sm" tone="secondary">
            目录里没有这个地址段。回组件目录挑一件，或者从概览的场景入口进。
          </Text>
          <Row gap={8} align="center">
            <Button variant="primary" onClick={backToCatalog}>
              回到组件目录
            </Button>
          </Row>
        </Stack>
      ) : Example === undefined ? (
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
        <section id="example" className={sectionStyle}>
          <h2 className={sectionTitleStyle}>示例</h2>
          {/* 按组件渲染（不是 `Example()`）；`key` 让换组件时示例自己的 hooks 状态整棵重建。
              走 `createElement`：组件引用是从目录查表来的，JSX 标签写法会被 `react(static-components)`
              当成「render 期创建组件」误报。 */}
          {createElement(Example, { key: entry.name })}
        </section>
      )}

      {previous === undefined && next === undefined ? null : (
        <nav className={pagerStyle} data-role="gallery-pager" aria-label="上一件 / 下一件">
          {previous === undefined ? null : (
            <a
              className={pagerLinkStyle}
              href={`/components/${previous.slug}`}
              data-role="gallery-pager-prev"
              data-component={previous.name}
              onClick={(event) => {
                followGalleryLink(event, `/components/${previous.slug}`, router);
              }}
            >
              <span className={pagerDirectionStyle}>← 上一个</span>
              <span className={pagerDirectionStyle}>·</span>
              <span className={pagerNameStyle}>{previous.name}</span>
            </a>
          )}
          {next === undefined ? null : (
            <a
              className={`${pagerLinkStyle} ${pagerNextStyle}`}
              href={`/components/${next.slug}`}
              data-role="gallery-pager-next"
              data-component={next.name}
              onClick={(event) => {
                followGalleryLink(event, `/components/${next.slug}`, router);
              }}
            >
              <span className={pagerDirectionStyle}>下一个</span>
              <span className={pagerDirectionStyle}>·</span>
              <span className={pagerNameStyle}>{next.name}</span>
              <span className={pagerDirectionStyle}>→</span>
            </a>
          )}
        </nav>
      )}
    </GalleryShell>
  );
}
