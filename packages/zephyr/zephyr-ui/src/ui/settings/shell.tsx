// 设置页的壳（`/settings/{section}`）：占 `main` 区域，左侧分节导航 + 右侧内容区。
//
// 与上游 dialog 壳（`ui-settings-general` 的 `SettingsRoot`）的区别：**没有遮罩、没有 `role="dialog"` /
// `aria-modal`、没有关闭按钮与 focus trap**——设置是 `main` 的一页（见本包 ADR）。
// 分节导航读 `settings.section` 位置的条目（壳里不写死分节 id）；内容区经 `settings.section.view` 工厂。
//
// 导航与当前分节都走 `Router` 契约：壳不写地址、不合成事件、也不自己匹配地址——分节参数名与地址路径
// 都从路由表那一条（`match().route`）取，路由表改了 path 或参数名，壳跟着走。
import { useCallback, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import {
  Router,
  type PropsRenderFactories,
  type RouterMatch,
  type SlotsClient,
} from "@morlay/zephyr-ui/contract";
import { SettingsSectionSlot } from "../slots/dsh-client-ui-settings.slots.ts";
import { SETTINGS_SECTION_KEY, SETTINGS_SECTION_VIEW_KEY, settingsSectionsOf } from "./defaults.ts";
import css from "./shell.module.css";

/** `settings.section.view` 工厂的渲染面（上游 `PropsRenderFactories` 那一格）。 */
export type RenderFactorySlot = PropsRenderFactories["renderFactorySlot"];

/** 设置页壳的文案函数（`settings.page` 字典，由 `SettingsPageSeat` 的 `seatLocale` 给）。 */
export type SettingsShellTranslate = (key: string) => string;

/** 设置页壳收到的 props。 */
export interface SettingsShellProps {
  /** `slots` 契约面（读分节注册表 + 订阅它的变化）。 */
  readonly slots: SlotsClient;
  /** 路由行的对外面（分节参数、当前地址、导航都走它）；不装路由行时没有。 */
  readonly router: Router | undefined;
  /** 工厂渲染面（内容区走 `settings.section.view`）。 */
  readonly renderFactorySlot: RenderFactorySlot;
  /** 字典的翻译函数。 */
  readonly t: SettingsShellTranslate;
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
 * 某个分节的地址：把路由表那条的 `{参数}` 换成分节 id（路径从路由表取，不写死）。
 * @param match - 当前匹配结果。
 * @param param - 分节参数名。
 * @param section - 分节 id。
 * @returns 地址。
 */
function sectionPathOf(match: RouterMatch, param: string, section: string): string {
  return match.route.path.replace(`{${param}}`, section);
}

/**
 * 设置页的壳：分节导航 + 内容区。
 * @param props - `slots` 契约面、路由行的对外面、工厂渲染面与字典。
 * @returns 渲染结果。
 */
export function SettingsShell({
  slots,
  router,
  renderFactorySlot,
  t,
}: SettingsShellProps): ReactNode {
  // 分节注册表与路由状态都会变：用它们的版本号 / 当前匹配当快照。
  useSyncExternalStore(
    useCallback((listener: () => void) => slots.subscribe(SETTINGS_SECTION_KEY, listener), [slots]),
    () => slots.getVersion(SETTINGS_SECTION_KEY),
  );
  const match = useSyncExternalStore(
    useCallback((listener: () => void) => router?.onChange(listener) ?? (() => {}), [router]),
    () => router?.match(),
  );
  const rows = settingsSectionsOf(slots);
  if (router === undefined || match === undefined) {
    return (
      <div className={css.page} data-role="settings-page">
        <div className={css.content} data-role="settings-page-error" role="alert">
          {t("page.missing")}
        </div>
      </div>
    );
  }
  const param = sectionParamOf(match);
  const requested = param === undefined ? undefined : match.params[param];
  const active = requested ?? rows[0]?.id;
  if (requested !== undefined && !rows.some((row) => row.id === requested)) {
    // 不可解析的参数（未注册的分节）：**地址保留**，这里给错误态（不静默改地址）。
    return (
      <div className={css.page} data-role="settings-page">
        <nav className={css.nav} data-role="settings-nav" aria-label={t("title")}>
          <div className={css.navList}>
            {rows.map((row) => (
              <button
                key={row.id}
                type="button"
                className={css.navCell}
                data-section-role={row.id}
                data-role="button"
                onClick={() => {
                  if (param !== undefined) router.push(sectionPathOf(match, param, row.id));
                }}
              >
                <span className={css.navLabel}>{row.label}</span>
              </button>
            ))}
          </div>
        </nav>
        <div className={css.content} data-role="settings-content">
          <div data-role="settings-section-error" role="alert">
            {t("section.missing")}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={css.page} data-role="settings-page">
      <nav className={css.nav} data-role="settings-nav" aria-label={t("title")}>
        <div className={css.navList}>
          {rows.map((row) => (
            <button
              key={row.id}
              type="button"
              className={row.id === active ? `${css.navCell} ${css.active}` : css.navCell}
              aria-current={row.id === active ? "true" : undefined}
              data-section-role={row.id}
              data-role="button"
              onClick={() => {
                if (param !== undefined) router.push(sectionPathOf(match, param, row.id));
              }}
            >
              <span className={css.navLabel}>{row.label}</span>
            </button>
          ))}
        </div>
      </nav>
      <div className={css.content} data-role="settings-content">
        {active !== undefined &&
          renderFactorySlot(SETTINGS_SECTION_VIEW_KEY, {
            id: active,
            // 离开设置：回 root。分节自己不渲染关闭控件（上游各分节也不渲染）——见 ADR 的现状句。
            close: () => {
              router.push("/");
            },
          })}
      </div>
    </div>
  );
}
