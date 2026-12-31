// 首页（`/`）：**场景组合的 showcase**——几个由多组件搭起来的真实场景，不放全部组件的状态矩阵。
//
// 首页只回答「这些组件怎么搭在一起」；单件的全部状态矩阵在 `/components/<kebab>` 的详情页。
// 每个场景下面给「相关组件」入口（`router.push` 到那些组件的详情页），首页因此是目录的一扇门。
// 场景清单自动聚合（`showcases/index.ts` 用 `import.meta.glob` 收 `showcases/*.tsx`）。
import type { ReactNode } from "react";
import { Button, Row, Stack, Text } from "@morlay/zephyr-ui";
import { gallerySlugOf } from "./catalog.ts";
import { GalleryShell, type GalleryPageProps } from "./GalleryShell.tsx";
import { GALLERY_SHOWCASES } from "./showcases/index.ts";
import { sectionStyle } from "./gallery.css.ts";

/**
 * 画首页（场景 showcase）。
 * @param props - 主题服务与路由行的对外面。
 * @returns 整页。
 */
export function GalleryHomePage({ theme, router }: GalleryPageProps): ReactNode {
  return (
    <GalleryShell
      theme={theme}
      router={router}
      page="home"
      title="Zephyr UI Gallery"
      description="zephyr-ui 的场景 showcase：几组真实页面怎么用组件搭起来。单件的全部状态矩阵在「组件目录」里，从下面每个场景的相关组件或顶部目录入口进。"
    >
      <Stack gap={24}>
        {GALLERY_SHOWCASES.map(({ id, title, description, Scene, components }) => (
          <section
            key={id}
            className={sectionStyle}
            data-role="gallery-showcase"
            data-showcase={id}
          >
            <Stack gap={2}>
              <Text as="h2" size="lg" weight="medium">
                {title}
              </Text>
              <Text size="sm" tone="secondary">
                {description}
              </Text>
            </Stack>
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
      </Stack>
    </GalleryShell>
  );
}
