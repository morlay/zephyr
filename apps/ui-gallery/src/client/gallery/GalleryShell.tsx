// 三页（首页 / 组件目录 / 组件详情）共用的外壳：页头 + 导航行（首页 / 组件目录 / 面包屑）
// + 主题工具栏 + theming 侧边栏。
//
// 外壳不碰路由表：它拿到的 `router` 是 `Router` 契约（座位 `inject(Router)` 后经 props 传进来），
// 导航只 `push` 地址，页面切换由路由行驱动 `main` 的选中项；面包屑由页面自己给。
//
// 主题：`ThemeClient.setTheme` 写偏好，`ThemePresenter`（布局行）在 `theme/change` 时投影
// `body[data-ds-dark-theme]` 与 `html.style.colorScheme`（外壳不自己写这两个 DOM 属性）。
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Router, RouterMatch, ThemeClient } from "@morlay/zephyr-ui/contract";
import {
  Button,
  PageLayout,
  Row,
  SegmentedControl,
  Stack,
  Switch,
  type SegmentedControlOption,
} from "@morlay/zephyr-ui";
import {
  THEME_PREFERENCES,
  applyGalleryPlatform,
  domSummaryOf,
  type GalleryPlatform,
  type ThemePreference,
  type ThemeSnapshot,
} from "./theme.ts";
import { GalleryThemingPanel } from "./theming/GalleryThemingPanel.tsx";
import { breadcrumbStyle, navStyle } from "./gallery.css.ts";

/** 三页的页面身份（`data-page` 与导航的当前态用它）。 */
export type GalleryPageKind = "home" | "catalog" | "detail";

/** 主题偏好的展示名（键集由 `THEME_PREFERENCES` 约束：新增偏好会缺 key 编译报错）。 */
const PREFERENCE_LABELS: Readonly<Record<ThemePreference, string>> = {
  light: "亮",
  dark: "暗",
  system: "跟随系统",
};

const PREFERENCE_OPTIONS: readonly SegmentedControlOption<ThemePreference>[] =
  THEME_PREFERENCES.map((value) => ({ value, label: PREFERENCE_LABELS[value] }));

/** 外壳的 props。 */
export interface GalleryShellProps {
  /** 主题服务（由座位行 `inject(ThemeClient)` 后经 props 传入）。 */
  readonly theme: ThemeClient;
  /** 路由行的对外面（导航与面包屑走它；地址是唯一真源）。 */
  readonly router: Router;
  /** 这一页是哪一页（导航的当前态与 `data-page`）。 */
  readonly page: GalleryPageKind;
  /** 页头标题。 */
  readonly title: ReactNode;
  /** 页头说明（可省）。 */
  readonly description?: ReactNode;
  /** 导航行里的面包屑（详情页给「组件目录 / Button」；可省）。 */
  readonly breadcrumb?: ReactNode;
  /** 正文。 */
  readonly children: ReactNode;
}

/**
 * 订阅当前路由的匹配结果（地址变、匹配结果变时重渲染）。
 *
 * 详情页的 `{name}` 参数不能只在座位渲染时读一次：`/components/button` → `/components/select` 的
 * `main` 键是同一个（座位不会重挂），页面必须跟着 `Router` 的变化重渲染。
 * @param router - 路由行的对外面。
 * @returns 当前匹配结果（未命中时是 `undefined`）。
 */
export function useGalleryMatch(router: Router): RouterMatch | undefined {
  const subscribe = useCallback((listener: () => void) => router.onChange(listener), [router]);
  return useSyncExternalStore(subscribe, () => router.match());
}

/**
 * 画共用的外壳（页头 + 导航行 + 主题工具栏 + 正文 + theming 侧边栏）。
 * @param props - 主题服务、路由面、页面身份、标题与正文。
 * @returns 整页。
 */
export function GalleryShell({
  theme,
  router,
  page,
  title,
  description,
  breadcrumb,
  children,
}: GalleryShellProps): ReactNode {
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
  return (
    <>
      <PageLayout
        data-role="gallery-page"
        data-page={page}
        title={title}
        description={description}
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
          <Row gap={8} align="center" data-role="gallery-nav" className={navStyle}>
            <Button
              variant={page === "home" ? "primary" : "ghost"}
              size="sm"
              onClick={() => {
                router.push("/");
              }}
            >
              首页
            </Button>
            <Button
              variant={page === "catalog" ? "primary" : "ghost"}
              size="sm"
              onClick={() => {
                router.push("/components");
              }}
            >
              组件目录
            </Button>
            {breadcrumb === undefined || breadcrumb === null ? null : (
              <span className={breadcrumbStyle} data-role="gallery-breadcrumb">
                {breadcrumb}
              </span>
            )}
          </Row>
          {children}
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

/** 三页共用的 props：主题服务 + 路由行的对外面（座位 `inject` 后经 props 传进来）。 */
export interface GalleryPageProps {
  /** 主题服务（由座位行 `inject(ThemeClient)` 后经 props 传入）。 */
  readonly theme: ThemeClient;
  /** 路由行的对外面（导航、面包屑与 `{name}` 参数都走它）。 */
  readonly router: Router;
}
