// 侧栏设置的两件东西：上游 `ui-settings-general` 那一行（**上游形态**用），与侧栏设置入口的座位（zephyr 形态用）。
//
// 上游 `ui-settings-general` 的 `apply` 一次注册两类东西——内容与 dialog 壳（`sidebar.settings` 的
// `SettingsRoot`，带 `role="dialog" aria-modal="true"`）。本仓设置是 `main` 的一页
// （`/settings/{section}`，见 zephyr-ui 的 ADR「设置由弹窗改页面」）：zephyr 形态不装那一行，内容由
// `settings-content-slots.ts` 重放、入口由本文件的座位顶上；**上游形态**（不装路由行的装配）装回这一行，
// 由 `provideSettingUi(upstreamSettingsShell)` 切换。
import * as UiSettingsGeneralPlugin from "@deepseek-ai/dsh-client-ui-settings-general/client";
import { inject, Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { ClientConnection, RemoteClient, RemoteAccessClient } from "@morlay/zephyr-app/ui";
import { Button, IconSettingsOutlineMedium } from "@morlay/zephyr-ui";
import {
  ConfigForms,
  Locale,
  PageRouteTableRef,
  Router,
  Seat,
  ShortcutCommandIdOf,
  ShortcutsClient,
  SlotSeat,
  SlotsClient as Slots,
  type SlotSeatProps,
} from "@morlay/zephyr-ui/contract";
import { defaultSettingsSection } from "@morlay/zephyr-ui/ui";
import type { ReactNode } from "react";
import { SettingsDictionary } from "./settings-dictionary.ts";
import { SidebarSettingsSlot } from "./slots/dsh-client-ui-sidebar.slots.ts";

/** 设置页在路由表里的 `main` 键（与 `SettingsPageSeat` 的 `@PageRoute("settings")` 同一格）。 */
const SETTINGS_ROUTE_KEY = "settings";

/** 设置入口的快捷键命令 id（与上游 `ui-settings-general` 同一个字符串：`settings.open`）。 */
export const SETTINGS_OPEN_SHORTCUT = ShortcutCommandIdOf("settings.open");

/**
 * 一个路由模式在给定参数值下的地址：把**第一个参数段**（`{name}`）换成值；没有参数段就原样返回；
 * 值缺席（注册表里还没有分节）时把那段整个去掉——缺的参数由路由行规范化补上。
 *
 * 地址从路由表值的 `path` 派生（与浏览器半路由行同一份表），本文件不写死 `/settings/{section}`；
 * 服务端没有页面前缀注册这一档，页面由 `ServeStatic` 的通配兜底出。
 * @param pattern - 路由表里的 `path` 模式（如 `/settings/{section}`）。
 * @param value - 参数值（第一个分节的 id），或 `undefined`。
 * @returns 地址。
 */
function addressOfRoute(pattern: string, value: string | undefined): string {
  const segment = /\{[^}/]+\}/u.exec(pattern);
  if (segment === null) return pattern;
  return value === undefined
    ? pattern.replace(`/${segment[0]}`, "")
    : pattern.replace(segment[0], encodeURIComponent(value));
}

/**
 * 设置页的地址：路由表里 `settings` 那条的 `path` 模式，第一个参数段换成缺省分节。
 *
 * 入口按钮与 `settings.open` 快捷键共用这一处派生（地址不写死：表把 path 改了入口跟着走）。
 * @param pageRoutes - 路由表值的装配期读口（不装路由行时缺席）。
 * @param section - 缺省分节 id（`settings.section` 的第一个条目），或 `undefined`。
 * @returns 地址；没有路由表或表里没有设置那条时是 `undefined`（不猜地址）。
 */
export function settingsAddress(
  pageRoutes: PageRouteTableRef | undefined,
  section: string | undefined,
): string | undefined {
  const pattern = pageRoutes?.table.find((spec) => spec.key === SETTINGS_ROUTE_KEY)?.path;
  return pattern === undefined ? undefined : addressOfRoute(pattern, section);
}

/**
 * `ctx.modules` 的占位面（上游行与 `host-release-change` 两处用）。
 *
 * 上游 `ui-settings-general`（设置面板的壳：`sidebar.settings` + 分节导航）会读
 * `ctx.modules.entries`（client 模块系统，用来提示"宿主版本变了，重载页面"）。那套东西来自 kernel 的
 * Loader（`loader.internal`），本仓的 vite 装配没有它 —— 给一个空面：设置面板可用，
 * 「宿主版本变化提示」这一项降级。
 */
export const MODULES_PLACEHOLDER = {
  entries: {
    dismissRelease: (): void => {},
    releaseChange: {
      getSnapshot: (): undefined => undefined,
      subscribe: (): (() => void) => () => {},
    },
  },
};

@Injectable()
export class SettingsGeneralSlots extends fromCordis(UiSettingsGeneralPlugin, {
  // 上游名 → 令牌：`modules` 不是令牌，表里的非令牌值原样交出（本仓没有上游的模块表）。
  deps: {
    slots: Slots,
    locale: Locale,
    connection: ClientConnection,
    remote: RemoteClient,
    configForms: ConfigForms,
    shortcuts: ShortcutsClient,
    modules: MODULES_PLACEHOLDER,
    remoteAccess: RemoteAccessClient,
  },
}) {
  // settings 组的挂载点是 SettingsHost（它提供 configForms，本行注入所以排在它之后）。
  // 每行各挂一份的代价是同一份 descriptor 登记多次：上游 registry 按 package 查重，换个 remote 实现就撞。
}

/**
 * 侧栏设置入口的座位（`sidebar.settings`，影子优先级 `-1`：上游 `SettingsRoot` 那一格是缺省 0）。
 *
 * 点后导航到设置页的第一个分节（分节注册表是 `settings.section` 位置的条目，壳里不写死分节 id）。
 * 缺省分节读 `defaultSettingsSection`（与路由行规范化缺分节用的是同一个读口）；**地址从路由表值派生**——
 * 路由表里 `key: "settings"` 那条的 `path` 模式，参数段换成第一个分节 —— 表把 path 改了入口跟着走。
 *
 * **不装路由行时这座位不注册**（`Router` 令牌缺席）：`sidebar.settings` 留给别的 occupant（上游那一形态是
 * `SettingsRoot`），上游行为不变（设计「不装路由行：上游行为不变」）。
 *
 * 控件用 zephyr-ui 的 `Button`（`data-role="button"`，ghost 档就是侧栏底部行那一档）+ 齿轮图标
 * （`IconSettingsOutlineMedium`，与上游同一个符号）；宽列带文案、窄轨只留可访问名；业务标记另起
 * `data-settings-entry-role`。文案取 `SettingsDictionary` 令牌（`provideSettingUi()` 的清单给令牌、
 * `SettingsContentSlots` 注册数据）；快捷键提示读快捷键目录里 `settings.open` 那一行（`aria-keyshortcuts`
 * 给无障碍、`title` 给 keycaps）。
 */
@Seat(SidebarSettingsSlot, { priority: -1 })
export class SettingsEntrySeat extends SlotSeat<typeof SidebarSettingsSlot> {
  /** 路由行的对外面（可选：不装路由行时是 `undefined`）。 */
  private readonly router = inject.optional(Router);

  /** 路由表值的装配期读口（可选：与 `Router` 同一张清单给）：入口的地址从这张表派生。 */
  private readonly pageRoutes = inject.optional(PageRouteTableRef);

  /** `slots` 契约面：缺省分节从 `settings.section` 位置的条目读。 */
  private readonly slots: Slots = inject(Slots);

  /** 设置面的字典令牌（入口的可访问名与可见文案）。 */
  private readonly dictionary: SettingsDictionary = inject(SettingsDictionary);

  /** 快捷键目录（`settings.open` 那一行给入口的 `aria-keyshortcuts` 与 `title` 提示）。 */
  private readonly shortcuts: ShortcutsClient = inject(ShortcutsClient);

  /** 装配期：没有 `Router` 令牌就不注册（不影子）；有就按影子优先级顶上。 */
  override onInit(): void {
    if (this.router === undefined) return;
    super.onInit();
  }

  /**
   * 渲染侧栏设置入口按钮。
   * @param props - `sidebar.settings` 的 owner props（宽列 / 窄轨）。
   * @returns 入口按钮。
   */
  override renderSeat(props: SlotSeatProps<typeof SidebarSettingsSlot>): ReactNode {
    const label = this.dictionary.t("trigger");
    // 快捷键文案读目录里 `settings.open` 那一行（缺省绑键由本仓注册、随平台解析）：没绑键时只给按钮名。
    const shortcut = this.shortcuts.catalog
      .getSnapshot()
      .find((row) => row.id === SETTINGS_OPEN_SHORTCUT);
    const keys = shortcut?.keys ?? [];
    return (
      <Button
        type="button"
        icon={<IconSettingsOutlineMedium />}
        aria-label={label}
        aria-keyshortcuts={shortcut?.aria}
        title={keys.length === 0 ? label : `${label} (${keys.join("")})`}
        data-settings-entry-role="entry"
        onClick={() => {
          this.open();
        }}
      >
        {props.wide ? label : null}
      </Button>
    );
  }

  /** 导航到设置页的第一个分节：地址由路由表里设置那条的 `path` 派生（表里没有它就不猜地址）。 */
  private open(): void {
    const address = settingsAddress(this.pageRoutes, defaultSettingsSection(this.slots));
    if (address === undefined) return;
    this.router?.push(address);
  }
}
