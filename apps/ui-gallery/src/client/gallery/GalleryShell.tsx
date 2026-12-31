// 文档站三栏壳：顶栏（站名 + 一级导航 + 主题工具）+ 左侧导航 + 主内容 + 右侧本页目录，四页共用。
//
// 外壳不碰路由表：它拿到的 `router` 是 `Router` 契约（座位 `inject(Router)` 后经 props 传进来），
// 导航只 `push` 地址，页面切换由路由行驱动 `main` 的选中项。
//
// 导航一律是 `<a href>`（能右键复制地址、键盘可达），普通左键点由 `followGalleryLink` 拦成 `router.push`。
// 当前态从两处读：`page`（页面身份：顶栏与「指南」分组）与 `Router` 的匹配结果（详情页的 `{name}`
// 地址段，侧栏组件列表那一项）。地址仍是唯一真源。
//
// 主题：`ThemeClient.setTheme` 写偏好，`ThemePresenter`（布局行）在 `theme/change` 时投影
// `body[data-ds-dark-theme]` 与 `html.style.colorScheme`（外壳不自己写这两个 DOM 属性）。
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from "react";
import type { Router, RouterMatch, ThemeClient } from "@morlay/zephyr-ui/contract";
import { SegmentedControl, type SegmentedControlOption } from "@morlay/zephyr-ui";
import {
  THEME_PREFERENCES,
  galleryPlatform,
  notifyThemeChanged,
  setGalleryPlatform,
  subscribeGalleryPlatform,
  subscribeThemeChanged,
  type GalleryPlatform,
  type ThemePreference,
  type ThemeSnapshot,
} from "./theme.ts";
import { galleryCatalog } from "./catalog.ts";
import {
  appStyle,
  brandStyle,
  layoutNoTocStyle,
  layoutStyle,
  mainNarrowStyle,
  mainStyle,
  mainWideStyle,
  pageStyle,
  preferenceCompactStyle,
  sidebarEmptyStyle,
  sidebarGroupStyle,
  sidebarGroupTitleStyle,
  sidebarLinkActiveStyle,
  sidebarLinkStyle,
  sidebarSearchStyle,
  sidebarStyle,
  tocLinkStyle,
  tocStyle,
  tocTitleStyle,
  topbarStyle,
  topbarToolsStyle,
  topnavLinkActiveStyle,
  topnavLinkStyle,
  topnavStyle,
} from "./gallery.css.ts";

/** 四页的页面身份（`data-page`、顶栏与侧栏的当前态用它）。 */
export type GalleryPageKind = "home" | "catalog" | "detail" | "theming";

/** 右侧「本页目录」的一节（`id` 是正文里的锚点，`title` 是链接文字）。 */
export interface GalleryTocItem {
  readonly id: string;
  readonly title: string;
}

/** 主题偏好的展示名（键集由 `THEME_PREFERENCES` 约束：新增偏好会缺 key 编译报错）。 */
export const GALLERY_PREFERENCE_LABELS: Readonly<Record<ThemePreference, string>> = {
  light: "亮",
  dark: "暗",
  system: "跟随系统",
};

/** 主题偏好分段控件的选项（顶栏与主题页共用一份）。 */
export const GALLERY_PREFERENCE_OPTIONS: readonly SegmentedControlOption<ThemePreference>[] =
  THEME_PREFERENCES.map((value) => ({ value, label: GALLERY_PREFERENCE_LABELS[value] }));

/** 一条导航项：标签 + 地址 + 哪些页面身份算它的当前态。 */
interface GalleryNavItem {
  readonly label: string;
  readonly href: string;
  readonly pages: readonly GalleryPageKind[];
}

/** 顶栏的一级导航（当前页 `aria-current="page"` 并高亮）。 */
const TOP_NAV: readonly GalleryNavItem[] = [
  { label: "概览", href: "/", pages: ["home"] },
  { label: "组件", href: "/components", pages: ["catalog", "detail"] },
  { label: "主题", href: "/theming", pages: ["theming"] },
];

/** 侧栏「指南」分组的条目（与顶栏同一套地址，标签更完整）。 */
const GUIDE_NAV: readonly GalleryNavItem[] = [
  { label: "概览", href: "/", pages: ["home"] },
  { label: "组件目录", href: "/components", pages: ["catalog"] },
  { label: "主题", href: "/theming", pages: ["theming"] },
];

/** 外壳的 props。 */
export interface GalleryShellProps {
  /** 主题服务（由座位行 `inject(ThemeClient)` 后经 props 传入）。 */
  readonly theme: ThemeClient;
  /** 路由行的对外面（导航走它；地址是唯一真源）。 */
  readonly router: Router;
  /** 这一页是哪一页（顶栏 / 侧栏的当前态与 `data-page`）。 */
  readonly page: GalleryPageKind;
  /** 这一页的分节（右侧 TOC 由它生成；缺省或空表不画 TOC、布局走两栏）。 */
  readonly toc?: readonly GalleryTocItem[];
  /** 主内容放宽到 960（主题页的 token 表要宽一些；缺省 820）。 */
  readonly wide?: boolean;
  /** 正文（题目区与各节由页面自己排）。 */
  readonly children: ReactNode;
}

/** 四页共用的 props：主题服务 + 路由行的对外面（座位 `inject` 后经 props 传进来）。 */
export interface GalleryPageProps {
  /** 主题服务（由座位行 `inject(ThemeClient)` 后经 props 传入）。 */
  readonly theme: ThemeClient;
  /** 路由行的对外面（导航、TOC 与 `{name}` 参数都走它）。 */
  readonly router: Router;
}

/** 主题快照 + 「刚被写过」的通知（订阅 `theme.ts` 的变更通知：顶栏与主题页显示同一份快照）。 */
export interface GalleryThemeState {
  /** 当前主题快照（`theme.getTheme()` 的最近一次读数）。 */
  readonly snapshot: ThemeSnapshot;
  /** 写完主题之后调：通知全部订阅者重读快照。 */
  readonly refresh: () => void;
}

/** 平台档 + 写入口（`html[data-platform]` 的唯一真源在 `theme.ts`）。 */
export interface GalleryPlatformState {
  /** 当前平台档。 */
  readonly platform: GalleryPlatform;
  /** 换平台档（投影 DOM 并通知订阅者）。 */
  readonly setPlatform: (next: GalleryPlatform) => void;
}

/** 一条导航链接的 props（`data-*` 是判据要的钩子：`data-href` / `data-component` / `data-slug`）。 */
interface GalleryNavLinkProps {
  readonly router: Router;
  readonly href: string;
  readonly active: boolean;
  readonly className: string;
  readonly activeClassName?: string;
  readonly children: ReactNode;
  readonly "data-role"?: string;
  readonly "data-href"?: string;
  readonly "data-component"?: string;
  readonly "data-slug"?: string;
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
 * 订阅主题快照：初始读一次 `theme.getTheme()`，之后每次 `notifyThemeChanged` 重读。
 * @param theme - 主题服务。
 * @returns 快照与「写完之后通知」的回调。
 */
export function useGalleryTheme(theme: ThemeClient): GalleryThemeState {
  const [snapshot, setSnapshot] = useState<ThemeSnapshot>(() => theme.getTheme());
  useEffect(
    () =>
      subscribeThemeChanged(() => {
        setSnapshot(theme.getTheme());
      }),
    [theme],
  );
  const refresh = useCallback((): void => {
    notifyThemeChanged();
  }, []);
  return { snapshot, refresh };
}

/**
 * 订阅平台档（`/theming` 的「外观」节用它；`theme.ts` 的那份 store 是唯一真源）。
 * @returns 平台档与写入口。
 */
export function useGalleryPlatform(): GalleryPlatformState {
  const [platform, setPlatformState] = useState<GalleryPlatform>(() => galleryPlatform());
  useEffect(
    () =>
      subscribeGalleryPlatform(() => {
        setPlatformState(galleryPlatform());
      }),
    [],
  );
  return { platform, setPlatform: setGalleryPlatform };
}

/**
 * 链接点击：普通左键点击拦下来走 `router.push`；带修饰键或中键照浏览器默认（新窗口打开）。
 * @param event - 点击事件。
 * @param href - 目标地址。
 * @param router - 路由行的对外面。
 */
export function followGalleryLink(
  event: MouseEvent<HTMLAnchorElement>,
  href: string,
  router: Router,
): void {
  // 只拦普通的左键点击：新窗口 / 新标签打开照浏览器来（修饰键与中键放行）。
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  router.push(href);
}

/**
 * 画一条导航链接（`<a href>` + 当前态 `aria-current="page"`）。
 * @param props - 路由面、地址、当前态、类名与 `data-*` 钩子。
 * @returns 链接元素。
 */
function GalleryNavLink({
  router,
  href,
  active,
  className,
  activeClassName,
  children,
  ...rest
}: GalleryNavLinkProps): ReactNode {
  const classes =
    active && activeClassName !== undefined ? `${className} ${activeClassName}` : className;
  return (
    <a
      {...rest}
      href={href}
      className={classes}
      aria-current={active ? "page" : undefined}
      onClick={(event) => {
        followGalleryLink(event, href, router);
      }}
    >
      {children}
    </a>
  );
}

/**
 * 画共用的文档站外壳（顶栏 + 左侧导航 + 主内容 + 右侧本页目录）。
 * @param props - 主题服务、路由面、页面身份、分节与正文。
 * @returns 整页。
 */
export function GalleryShell({
  theme,
  router,
  page,
  toc,
  wide,
  children,
}: GalleryShellProps): ReactNode {
  const { snapshot, refresh } = useGalleryTheme(theme);
  const match = useGalleryMatch(router);
  // 侧栏的「搜索组件」过滤词：只筛「组件」与「布局原语」两组条目（「指南」组照旧）。
  const [needle, setNeedle] = useState("");
  // 详情页才有当前地址段：侧栏组件列表那一项按它高亮。
  const activeSlug = page === "detail" ? match?.params.name : undefined;
  const catalog = galleryCatalog();
  const trimmed = needle.trim().toLowerCase();
  const matchesNeedle = (entry: { readonly name: string; readonly slug: string }): boolean =>
    trimmed === "" || entry.name.toLowerCase().includes(trimmed) || entry.slug.includes(trimmed);
  const componentEntries = catalog.entries
    .filter((entry) => entry.category === "components")
    .filter(matchesNeedle);
  const layoutEntries = catalog.entries
    .filter((entry) => entry.category === "layouts")
    .filter(matchesNeedle);
  const noMatch = trimmed !== "" && componentEntries.length === 0 && layoutEntries.length === 0;
  const hasToc = toc !== undefined && toc.length > 0;
  return (
    <div className={appStyle} data-role="gallery-app">
      <header className={topbarStyle} data-role="gallery-topbar">
        <a
          className={brandStyle}
          href="/"
          onClick={(event) => {
            followGalleryLink(event, "/", router);
          }}
        >
          Zephyr UI
        </a>
        <nav className={topnavStyle} data-role="gallery-topnav" aria-label="一级导航">
          {TOP_NAV.map((item) => (
            <GalleryNavLink
              key={item.href}
              router={router}
              href={item.href}
              active={item.pages.includes(page)}
              className={topnavLinkStyle}
              activeClassName={topnavLinkActiveStyle}
              data-href={item.href}
            >
              {item.label}
            </GalleryNavLink>
          ))}
        </nav>
        <div className={topbarToolsStyle}>
          <SegmentedControl
            className={preferenceCompactStyle}
            label="主题偏好（ThemeClient.setTheme）"
            value={snapshot.preference}
            options={GALLERY_PREFERENCE_OPTIONS}
            onChange={(next) => {
              theme.setTheme(next);
              refresh();
            }}
          />
        </div>
      </header>
      <div className={hasToc ? layoutStyle : layoutNoTocStyle}>
        <aside className={sidebarStyle} data-role="gallery-sidebar">
          <input
            type="search"
            className={sidebarSearchStyle}
            aria-label="搜索组件"
            placeholder="搜索组件…"
            data-role="gallery-sidebar-search"
            value={needle}
            onChange={(event) => {
              setNeedle(event.target.value);
            }}
          />
          <nav className={sidebarGroupStyle} aria-label="指南">
            <span className={sidebarGroupTitleStyle}>指南</span>
            {GUIDE_NAV.map((item) => (
              <GalleryNavLink
                key={item.href}
                router={router}
                href={item.href}
                active={item.pages.includes(page)}
                className={sidebarLinkStyle}
                activeClassName={sidebarLinkActiveStyle}
                data-role="gallery-sidenav-item"
                data-href={item.href}
              >
                {item.label}
              </GalleryNavLink>
            ))}
          </nav>
          {componentEntries.length === 0 ? null : (
            <nav className={sidebarGroupStyle} aria-label="组件">
              <span className={sidebarGroupTitleStyle}>组件</span>
              {componentEntries.map((entry) => (
                <GalleryNavLink
                  key={entry.name}
                  router={router}
                  href={`/components/${entry.slug}`}
                  active={activeSlug === entry.slug}
                  className={sidebarLinkStyle}
                  activeClassName={sidebarLinkActiveStyle}
                  data-role="gallery-sidenav-item"
                  data-component={entry.name}
                  data-slug={entry.slug}
                  data-href={`/components/${entry.slug}`}
                >
                  {entry.name}
                </GalleryNavLink>
              ))}
            </nav>
          )}
          {layoutEntries.length === 0 ? null : (
            <nav className={sidebarGroupStyle} aria-label="布局原语">
              <span className={sidebarGroupTitleStyle}>布局原语</span>
              {layoutEntries.map((entry) => (
                <GalleryNavLink
                  key={entry.name}
                  router={router}
                  href={`/components/${entry.slug}`}
                  active={activeSlug === entry.slug}
                  className={sidebarLinkStyle}
                  activeClassName={sidebarLinkActiveStyle}
                  data-role="gallery-sidenav-item"
                  data-component={entry.name}
                  data-slug={entry.slug}
                  data-href={`/components/${entry.slug}`}
                >
                  {entry.name}
                </GalleryNavLink>
              ))}
            </nav>
          )}
          {noMatch ? (
            <span className={sidebarEmptyStyle} data-role="gallery-sidebar-empty">
              没有匹配的组件
            </span>
          ) : null}
        </aside>
        <main
          className={`${mainStyle} ${wide === true ? mainWideStyle : mainNarrowStyle}`}
          data-role="gallery-content"
        >
          <div className={pageStyle} data-role="gallery-page" data-page={page}>
            {children}
          </div>
        </main>
        {toc !== undefined && toc.length > 0 ? (
          <nav className={tocStyle} data-role="gallery-toc" aria-label="本页目录">
            <span className={tocTitleStyle}>本页目录</span>
            {toc.map((item) => (
              <a key={item.id} className={tocLinkStyle} href={`#${item.id}`} data-anchor={item.id}>
                {item.title}
              </a>
            ))}
          </nav>
        ) : null}
      </div>
    </div>
  );
}
