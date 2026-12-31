// 设置页的壳（`/settings/{domain}`）：占 `main` 区域，按上游一级页面的两栏工作区布局（`PageLayout` 的
// `nav` 形态：52px 页头与窗口 chrome 同行，下面左列是设置导航（分节入口项 + 插件分组）、右列是内容区）。
//
// 左列顶部是 `settings.section` 的条目（`general` / `models` …，由 `PluginsNav` 的 `entries` 渲染），下面接插件的
// 「内置」组与追加分组。右侧按域分派：域命中某个分节条目 → `settings.section.view` 工厂；域以 `plugin:` 开头
// → 插件详情（内置卡片 / 追加分组条目 / 空态）；都不是 → 未注册分节的错误态（地址保留，不静默改地址）。
//
// 与上游 dialog 壳（`ui-settings-general` 的 `SettingsRoot`）的区别：**没有遮罩、没有 `role="dialog"` /
// `aria-modal`、没有关闭按钮与 focus trap**——设置是 `main` 的一页（见本包 ADR）。
//
// 导航与当前域都走 `Router` 契约：壳不写地址、不合成事件、也不自己匹配地址——域参数名与地址路径
// 都从路由表那一条（`match().route`）取，路由表改了 path 或参数名，壳跟着走。
import { useCallback, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import {
  Router,
  type PropsRenderFactories,
  type RouterMatch,
  type SlotsClient,
} from "@morlay/zephyr-ui/contract";
import { PageLayout } from "../components/PageLayout.tsx";
import { SettingsSectionSlot } from "../slots/dsh-client-ui-settings.slots.ts";
import {
  PLUGINS_DOMAIN_PREFIX,
  PLUGINS_LIST_DOMAIN,
  SETTINGS_SECTION_KEY,
  SETTINGS_SECTION_VIEW_KEY,
  settingsSectionsOf,
} from "./defaults.ts";
import { PluginsDetail } from "./plugins/plugins-detail.tsx";
import type { PluginsExtraGroup } from "./plugins/plugins-groups.ts";
import type { PluginsKey } from "./plugins/plugins-locales.ts";
import { PluginsNav } from "./plugins/plugins-nav.tsx";
import { PluginsItemRenderContext, type PluginsItemRender } from "./plugins/plugins-render.ts";
import { contentStyle } from "./shell.css.ts";

/** `settings.section.view` 工厂的渲染面（上游 `PropsRenderFactories` 那一格）。 */
export type RenderFactorySlot = PropsRenderFactories["renderFactorySlot"];

/** 设置页壳的文案函数（`settings.page` 字典，由 `SettingsPageSeat` 的 `seatLocale` 给）。 */
export type SettingsShellTranslate = (key: string) => string;

/** 设置页壳收到的 props。 */
export interface SettingsShellProps {
  /** `slots` 契约面（读分节注册表与插件条目 + 订阅它们的变化）。 */
  readonly slots: SlotsClient;
  /** 路由行的对外面（域参数、当前地址、导航都走它）；不装路由行时没有。 */
  readonly router: Router | undefined;
  /** 工厂渲染面（分节内容走 `settings.section.view`）。 */
  readonly renderFactorySlot: RenderFactorySlot;
  /** `main` 条目的 `plugins.item` 渲染面（插件详情经 context 取用）。 */
  readonly renderPluginsItem: PluginsItemRender;
  /** 上层追加的分组（连接器）；装配里没有实现时是 `undefined`。 */
  readonly extraGroups: readonly PluginsExtraGroup[] | undefined;
  /** 壳的字典（`settings.page`）。 */
  readonly t: SettingsShellTranslate;
  /** 插件域的字典（`settings.plugins`）。 */
  readonly tPlugins: (key: PluginsKey) => string;
}

/**
 * 某个域的地址：把路由表那条的 `{参数}` 换成域值（路径从路由表取，不写死）。
 * @param match - 当前匹配结果。
 * @param param - 域参数名。
 * @param domain - 域。
 * @returns 地址。
 */
function domainPathOf(match: RouterMatch, param: string, domain: string): string {
  return match.route.path.replace(`{${param}}`, domain);
}

/**
 * 这条路由的分节参数名（`slots` 关联里绑 `SettingsSectionSlot` 的那个 `param`）。
 * @param match - 当前匹配结果。
 * @returns 参数名；这条路由没有分节关联时是 `undefined`。
 */
function sectionParamOf(match: RouterMatch): string | undefined {
  for (const item of match.route.slots ?? []) {
    if (typeof item !== "object" || item === null) continue;
    if (item.position === SettingsSectionSlot) return item.param;
  }
  return undefined;
}

/**
 * 设置页的壳：设置导航（入口项 + 插件分组）+ 内容区。
 * @param props - `slots` 契约面、路由行的对外面、工厂渲染面、插件数据与字典。
 * @returns 渲染结果。
 */
export function SettingsShell({
  slots,
  router,
  renderFactorySlot,
  renderPluginsItem,
  extraGroups,
  t,
  tPlugins,
}: SettingsShellProps): ReactNode {
  // 分节注册表与路由状态都会变：用它们的版本号 / 当前匹配当快照。
  const version = useSyncExternalStore(
    useCallback((listener: () => void) => slots.subscribe(SETTINGS_SECTION_KEY, listener), [slots]),
    () => slots.getVersion(SETTINGS_SECTION_KEY),
  );
  const match = useSyncExternalStore(
    useCallback((listener: () => void) => router?.onChange(listener) ?? (() => {}), [router]),
    () => router?.match(),
  );
  void version;
  const rows = settingsSectionsOf(slots);
  if (router === undefined || match === undefined) {
    return (
      <PluginsItemRenderContext.Provider value={renderPluginsItem}>
        <PageLayout
          data-role="settings-page"
          title={t("title")}
          status={
            <div data-role="settings-page-error" role="alert">
              {t("page.missing")}
            </div>
          }
        />
      </PluginsItemRenderContext.Provider>
    );
  }
  const param = sectionParamOf(match);
  const requested = param === undefined ? undefined : match.params[param];
  const domain = requested ?? rows[0]?.id ?? PLUGINS_LIST_DOMAIN;
  const navigate = (next: string): void => {
    if (param !== undefined) router.push(domainPathOf(match, param, next));
  };
  const isSection = rows.some((row) => row.id === domain);
  const isPlugins = domain.startsWith(PLUGINS_DOMAIN_PREFIX);
  const nav = (
    <PluginsNav
      slots={slots}
      entries={rows}
      extraGroups={extraGroups}
      domain={domain}
      navigate={navigate}
      t={tPlugins}
    />
  );
  if (!isSection && !isPlugins) {
    // 不可解析的域（未注册的分节）：**地址保留**，这里给错误态（不静默改地址）。
    return (
      <PluginsItemRenderContext.Provider value={renderPluginsItem}>
        <PageLayout data-role="settings-page" title={t("title")} nav={nav}>
          <div className={contentStyle} data-role="settings-content">
            <div data-role="settings-section-error" role="alert">
              {t("section.missing")}
            </div>
          </div>
        </PageLayout>
      </PluginsItemRenderContext.Provider>
    );
  }
  return (
    <PluginsItemRenderContext.Provider value={renderPluginsItem}>
      <PageLayout data-role="settings-page" title={t("title")} nav={nav}>
        <div className={contentStyle} data-role="settings-content">
          {isSection ? (
            renderFactorySlot(SETTINGS_SECTION_VIEW_KEY, {
              id: domain,
              // 离开设置：回 root。分节自己不渲染关闭控件（上游各分节也不渲染）——见 ADR 的现状句。
              close: () => {
                router.push("/");
              },
            })
          ) : (
            <PluginsDetail
              slots={slots}
              extraGroups={extraGroups}
              domain={domain}
              renderPluginsItem={renderPluginsItem}
              t={tPlugins}
            />
          )}
        </div>
      </PageLayout>
    </PluginsItemRenderContext.Provider>
  );
}
