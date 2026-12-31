// 概览（`/`）：**场景组合的 showcase**——几个由多组件搭起来的真实场景，不放全部组件的状态矩阵。
//
// 概览只回答「这些组件怎么搭在一起」；单件的全部状态矩阵在 `/components/<kebab>` 的详情页。
// 每个场景下面给「相关组件」入口（`router.push` 到那些组件的详情页），概览因此是目录的一扇门。
// 场景清单自动聚合（`showcases/index.ts` 用 `import.meta.glob` 收 `showcases/*.tsx`）；右侧 TOC 就是这些场景。
import type { ReactNode } from "react";
import { Button, Row, Text } from "@morlay/zephyr-ui";
import { gallerySlugOf } from "./catalog.ts";
import { GalleryShell, type GalleryPageProps, type GalleryTocItem } from "./GalleryShell.tsx";
import { GALLERY_SHOWCASES } from "./showcases/index.ts";
import {
  detailHeaderStyle,
  leadStyle,
  pageTitleStyle,
  sectionStyle,
  sectionTitleStyle,
} from "./gallery.css.ts";

/**
 * 画概览页（场景 showcase）。
 * @param props - 主题服务与路由行的对外面。
 * @returns 整页。
 */
export function GalleryHomePage({ theme, router }: GalleryPageProps): ReactNode {
  const toc: readonly GalleryTocItem[] = GALLERY_SHOWCASES.map((showcase) => ({
    id: `showcase-${showcase.id}`,
    title: showcase.title,
  }));
  return (
    <GalleryShell theme={theme} router={router} page="home" toc={toc}>
      <header className={detailHeaderStyle}>
        <h1 className={pageTitleStyle}>Zephyr UI</h1>
        <p className={leadStyle}>
          zephyr-ui 的场景 showcase：几组真实页面怎么用组件搭起来。单件的全部状态矩阵在「组件」里，
          从下面每个场景的相关组件或左侧导航进。
        </p>
      </header>
      {GALLERY_SHOWCASES.map(({ id, title, description, Scene, components }) => (
        <section
          key={id}
          id={`showcase-${id}`}
          className={sectionStyle}
          data-role="gallery-showcase"
          data-showcase={id}
        >
          <h2 className={sectionTitleStyle}>{title}</h2>
          <p className={leadStyle}>{description}</p>
          <Scene />
          <Row gap={8} align="center" wrap data-role="gallery-showcase-links">
            <Text size="xs" tone="tertiary">
              相关组件
            </Text>
            {components.map((name) => (
              <span key={name} data-role="gallery-showcase-link" data-component={name}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    router.push(`/components/${gallerySlugOf(name)}`);
                  }}
                >
                  {name}
                </Button>
              </span>
            ))}
          </Row>
        </section>
      ))}
    </GalleryShell>
  );
}
