// 陈列页：全组件状态矩阵 + 顶部工具栏 + theming 侧边栏。
//
// 页面本体住框架层（`@morlay/zephyr-ui/gallery`），app 只交清单（`apps/AGENTS.md` 的「只交清单」）。
// 组件清单自动从组件 barrel 收集（`gallery-components.ts`），每件的状态矩阵是集中一份 demo 数据
// （`sections/*`）；没有 demo 的组件会出现在页面底部的「未陈列」区，用例断言它为空。
//
// 主题：`ThemeClient.setTheme` 写偏好，`ThemePresenter`（布局行）在 `theme/change` 时投影
// `body[data-ds-dark-theme]` 与 `html.style.colorScheme`（陈列页不自己写这两个 DOM 属性）。
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ThemeSnapshot } from "@deepseek-ai/dsh-client-ui-theme/client";
import {
  THEME_PREFERENCES,
  type ThemePreference,
} from "@deepseek-ai/dsh-client-ui-theme/src/theme-settings.ts";
import type { ThemeClient } from "@morlay/zephyr-ui/contract";
import {
  SegmentedControl,
  Switch,
  type SegmentedControlOption,
} from "../components/components/index.ts";
import { Row, Stack, Text } from "../components/layouts/index.ts";
import { PageLayout } from "@morlay/zephyr-ui";
import { galleryComponentNames, galleryLayoutNames } from "./gallery-components.ts";
import { buttonsDemos } from "./sections/buttons.tsx";
import { contentDemos } from "./sections/content.tsx";
import { disclosureDemos } from "./sections/disclosure.tsx";
import { displayDemos } from "./sections/display.tsx";
import { fieldsDemos } from "./sections/fields.tsx";
import { layoutDemos, PAGE_LAYOUT_DEMO } from "./sections/layout.tsx";
import { overlaysDemos } from "./sections/overlays.tsx";
import { pickersDemos } from "./sections/pickers.tsx";
import { structureDemos } from "./sections/structure.tsx";
import { applyGalleryPlatform, domSummaryOf, type GalleryPlatform } from "./theme.ts";
import { GalleryThemingPanel } from "./theming/GalleryThemingPanel.tsx";
import css from "./gallery.module.css";

/** 主题偏好的展示名（键集由上游 `THEME_PREFERENCES` 约束：新增偏好会缺 key 编译报错）。 */
const PREFERENCE_LABELS: Readonly<Record<ThemePreference, string>> = {
  light: "亮",
  dark: "暗",
  system: "跟随系统",
};

const PREFERENCE_OPTIONS: readonly SegmentedControlOption<ThemePreference>[] =
  THEME_PREFERENCES.map((value) => ({ value, label: PREFERENCE_LABELS[value] }));

/** 组件面的自动清单（来自 `src/components/components/index.ts`，不手写）。 */
const COMPONENT_NAMES = galleryComponentNames();

/** 布局原语的自动清单（来自 `src/components/layouts/index.ts`）+ 独立页面容器。 */
const LAYOUT_NAMES: readonly string[] = [...galleryLayoutNames(), PAGE_LAYOUT_DEMO];

/** 一个陈列分组：分组标题 + 成员来源（自动清单）+ 组件名 → 卡片（集中一份 demo 数据）。 */
interface GalleryGroup {
  readonly id: string;
  readonly title: string;
  readonly members: readonly string[];
  readonly demos: Readonly<Record<string, () => ReactNode>>;
}

// 分组与 demo 数据集中在这里；成员清单来自自动收集（`members`），不手写。
const GALLERY_GROUPS: readonly GalleryGroup[] = [
  { id: "buttons", title: "按钮", members: COMPONENT_NAMES, demos: buttonsDemos() },
  { id: "fields", title: "表单", members: COMPONENT_NAMES, demos: fieldsDemos() },
  { id: "disclosure", title: "折叠与气泡", members: COMPONENT_NAMES, demos: disclosureDemos() },
  { id: "overlays", title: "浮层与视图切换", members: COMPONENT_NAMES, demos: overlaysDemos() },
  { id: "display", title: "展示与信息", members: COMPONENT_NAMES, demos: displayDemos() },
  { id: "pickers", title: "选择与调整", members: COMPONENT_NAMES, demos: pickersDemos() },
  { id: "content", title: "内容与状态", members: COMPONENT_NAMES, demos: contentDemos() },
  { id: "structure", title: "结构、层级与流程", members: COMPONENT_NAMES, demos: structureDemos() },
  { id: "layout", title: "布局原语与页面容器", members: LAYOUT_NAMES, demos: layoutDemos() },
];

/** 陈列页的 props。 */
export interface GalleryPageProps {
  /** 主题服务（由座位行 `inject(ThemeClient)` 后经 props 传入）。 */
  readonly theme: ThemeClient;
}

/**
 * 画陈列页。
 * @param props - 主题服务。
 * @returns 整页。
 */
export function GalleryPage({ theme }: GalleryPageProps): ReactNode {
  const [snapshot, setSnapshot] = useState<ThemeSnapshot>(() => theme.getTheme());
  const [domSummary, setDomSummary] = useState(() => domSummaryOf());
  const [platform, setPlatform] = useState<GalleryPlatform>("browser");
  const refresh = (): void => {
    setSnapshot(theme.getTheme());
    setDomSummary(domSummaryOf());
  };
  useEffect(() => {
    applyGalleryPlatform(platform);
    return () => {
      applyGalleryPlatform("browser");
    };
  }, [platform]);
  const covered = useMemo(
    () => new Set(GALLERY_GROUPS.flatMap((group) => Object.keys(group.demos))),
    [],
  );
  const uncovered = useMemo(() => COMPONENT_NAMES.filter((name) => !covered.has(name)), [covered]);
  return (
    <>
      <PageLayout
        data-role="gallery-page"
        title="Zephyr UI Gallery"
        description="packages/zephyr/zephyr-ui 的全部组件与布局原语：每件一格状态矩阵。hover / focus-visible 直接悬停或 Tab 聚焦；交互件可点；右侧是主题工具（ThemeClient）。"
        actions={
          <Row gap={12} align="center">
            <SegmentedControl
              label="主题偏好（ThemeClient.setTheme）"
              value={snapshot.preference}
              options={PREFERENCE_OPTIONS}
              onChange={(next) => {
                theme.setTheme(next);
                refresh();
              }}
            />
            <Switch
              checked={platform === "darwin"}
              onChange={(next) => {
                setPlatform(next ? "darwin" : "browser");
              }}
              label="模拟 macOS 平台（html[data-platform=darwin]）"
            />
          </Row>
        }
      >
        <Stack gap={24}>
          {GALLERY_GROUPS.map((group) => {
            const groupNames = group.members.filter((name) => group.demos[name] !== undefined);
            return (
              <section
                key={group.id}
                className={css.section}
                data-role="gallery-section"
                data-section={group.id}
              >
                <Text as="h2" size="lg" weight="medium">
                  {group.title}
                </Text>
                <div className={css.grid}>
                  {groupNames.map((name) => {
                    const demo = group.demos[name];
                    return demo === undefined ? null : <Fragment key={name}>{demo()}</Fragment>;
                  })}
                </div>
              </section>
            );
          })}
          {uncovered.length === 0 ? null : (
            <section className={css.section} data-role="gallery-section" data-section="uncovered">
              <Text as="h2" size="lg" weight="medium" tone="danger">
                未陈列的组件
              </Text>
              <Text size="sm" tone="secondary">
                新增组件后请在 `src/gallery/sections/` 里补 demo：
                {uncovered.join("、")}
              </Text>
            </section>
          )}
        </Stack>
      </PageLayout>
      <GalleryThemingPanel
        theme={theme}
        snapshot={snapshot}
        domSummary={domSummary}
        onChanged={refresh}
      />
    </>
  );
}
