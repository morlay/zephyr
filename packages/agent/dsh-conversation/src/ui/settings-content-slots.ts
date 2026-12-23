// 设置页的**内容贡献**：上游 `ui-settings-general` 的 `apply` 一次注册两类东西——内容与 dialog 壳。
// 本仓设置是 `main` 的一页（zephyr-ui 的 ADR「设置由弹窗改页面」），所以不装那一行，改为在这里只重放
// **内容**贡献：上游组件与它的 props 契约从上游深引（不复制实现），只把注册照上游那一份重放。
//
// 重放的清单（照上游 `src/client/index.ts` 的 `apply`）：`settings` 字典；`settings.section` 的 `general`
// 条目与 `settings.general.group` 的六组；`developer-tools` 与 `current-version` 两条条目（桌面桥在位时再加
// `desktop-update-channel` 与 `shell.overlay` 的 `desktop-channel-toast`）；`sidebar.toggle.badge` 的更新徽章；
// `shell.overlay` 的 `host-release-change`。
//
// 不重放（dialog 壳）：`sidebar.settings` 的 `SettingsRoot`（dialog 壳，占着那一格的是
// 侧栏入口座位）、`settings.open` 快捷键、`settings.trigger` / `settings.header` / `settings.close` /
// `settings.action`（dialog chrome）。`settings.section.view` 工厂由 zephyr-ui 的 `SettingsSectionViewRow`
// 注册——与上游那一行同名，二者只能装一个（同时装会抛 already has a definition）。
//
// 两处降级（上游那一份有、本仓没有承载者）：`developer-tools` 的 `productAnalytics` 埋点（本仓没有那一面）；
// `host-release-change` 的模块系统（本仓 vite 装配没有 kernel Loader，见 `MODULES_PLACEHOLDER`）。
//
// 两形态：本文件的两条行属于 **zephyr 形态**（默认）；不装路由行的装配用 `provideSettingUi(upstreamSettingsShell)`
// 切回**上游形态**（换回 `SettingsGeneralSlots` 那一行，见文件末尾的 feature）。
import {
  CurrentVersionRow,
  type CurrentVersionRowInjected,
} from "@deepseek-ai/dsh-client-ui-settings-general/src/client/CurrentVersionRow.tsx";
import {
  DesktopChannelRow,
  DesktopChannelToast,
} from "@deepseek-ai/dsh-client-ui-settings-general/src/client/DesktopChannelRow.tsx";
import { DesktopUpdateBadge } from "@deepseek-ai/dsh-client-ui-settings-general/src/client/DesktopUpdateIndicator.tsx";
import {
  DesktopChannelSource,
  type DesktopChannelSnapshot,
} from "@deepseek-ai/dsh-client-ui-settings-general/src/client/desktop-channel-source.ts";
import { DesktopUpdateSource } from "@deepseek-ai/dsh-client-ui-settings-general/src/client/desktop-update-source.ts";
import {
  DeveloperToolsRow,
  type DeveloperToolsRowInjected,
} from "@deepseek-ai/dsh-client-ui-settings-general/src/client/DeveloperToolsRow.tsx";
import {
  GeneralSection,
  type GeneralSectionInjected,
} from "@deepseek-ai/dsh-client-ui-settings-general/src/client/GeneralSection.tsx";
import {
  DataGroup,
  DisplayGroup,
  GeneralGroup,
  InteractionGroup,
  NotificationsGroup,
  UpdatesGroup,
} from "@deepseek-ai/dsh-client-ui-settings-general/src/client/GeneralGroup.tsx";
import { compareGroupOrder } from "@deepseek-ai/dsh-client-ui-settings-general/src/client/group-order.ts";
import {
  HostReleasePrompt,
  type HostReleasePromptInjected,
} from "@deepseek-ai/dsh-client-ui-settings-general/src/client/HostReleasePrompt.tsx";
import {
  de,
  en,
  es,
  fr,
  ja,
  pt,
  ru,
  zh,
} from "@deepseek-ai/dsh-client-ui-settings-general/src/client/locales.ts";
import type { DesktopUpdateBridge } from "@deepseek-ai/dsh-client-ui-settings-general/src/types.ts";
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import { ClientConnection } from "@morlay/zephyr-app/ui";
import {
  ConfigForms,
  Locale,
  LocaleRegistrar,
  PageRouteTableRef,
  Router,
  ShortcutsClient,
  localeNamespaceOf,
  slotKeyOf,
  slotMetaOf,
  slotSpecOf,
  SlotsClient as Slots,
  type SlotClassLike,
} from "@morlay/zephyr-ui/contract";
import {
  registerAtRuntime,
  SettingsActionSlot,
  SettingsCloseSlot,
  SettingsGeneralGroupDisplayItemSlot,
  SettingsGeneralGroupSlot,
  SettingsGeneralGroupUpdatesItemSlot,
  SettingsGeneralItemSlot,
  SettingsGeneralGroupInteractionItemSlot,
  SettingsGeneralGroupNotificationsItemSlot,
  SettingsGeneralGroupDataItemSlot,
  SettingsHeaderSlot,
  SettingsLauncherSlot,
  SettingsNoticeSlot,
  SettingsOnboardingSlot,
  SettingsPageSeat,
  SettingsSectionIconSlot,
  SettingsSectionSlot,
  SettingsSectionViewRow,
  SettingsTriggerSlot,
  ShellOverlaySlot,
  defaultSettingsSection,
  type SlotsRuntimeFace,
  type SlotEntryChildSpec,
} from "@morlay/zephyr-ui/ui";
import {
  SidebarSettingsSlot,
  SidebarToggleBadgeSlot,
} from "./slots/dsh-client-ui-sidebar.slots.ts";
import type { ProviderEntry, ProviderFeature } from "@morlay/zephyr";
import { SettingsDictionary } from "./settings-dictionary.ts";
import {
  MODULES_PLACEHOLDER,
  SETTINGS_OPEN_SHORTCUT,
  SettingsEntrySeat,
  SettingsGeneralSlots,
  settingsAddress,
} from "./settings-general-slots.tsx";

/**
 * 字典命名空间（注册项选项的 `locale` 用）：从 `SettingsDictionary` 的 `@LocaleNamespace` 取，本文件不写第二处字面量。
 * @returns 命名空间名。
 */
function settingsNamespace(): string {
  const meta = localeNamespaceOf(SettingsDictionary);
  if (meta === undefined) {
    throw new TypeError("[settings] SettingsDictionary 没有 @LocaleNamespace 声明");
  }
  return meta.ns;
}

const NS = settingsNamespace();

/** 本文件用到的位置键（从生成物的位置类取；生成物改名 / 改键时这里跟着变，不写死字面量）。 */
const GROUP_KEY = slotKeyOf(SettingsGeneralGroupSlot);
const SECTION_KEY = slotKeyOf(SettingsSectionSlot);
const DISPLAY_ITEM_KEY = slotKeyOf(SettingsGeneralGroupDisplayItemSlot);
const UPDATES_ITEM_KEY = slotKeyOf(SettingsGeneralGroupUpdatesItemSlot);
const BADGE_KEY = slotKeyOf(SidebarToggleBadgeSlot);
const OVERLAY_KEY = slotKeyOf(ShellOverlaySlot);
const SIDEBAR_SETTINGS_KEY = slotKeyOf(SidebarSettingsSlot);

/**
 * 一个子位置的声明：键、kind / scope 与 `inline` 全从生成物的位置类取，不写死字面量。
 * @param position - 子位置类。
 * @returns `{ [键]: spec }`，可直接展开进注册选项的 `children`。
 */
function childOf(position: SlotClassLike): Record<string, SlotEntryChildSpec> {
  const meta = slotMetaOf(position);
  return {
    [slotKeyOf(position)]: {
      ...slotSpecOf(position),
      ...(meta?.inline === true ? { inline: true } : {}),
    },
  };
}

/** 桌面预载桥：Electron 才有，普通浏览器里 `globalThis.dshDesktop` 不存在。 */
interface DesktopCarrier {
  readonly dshDesktop?: {
    readonly protocolVersion: number;
    readonly updates?: DesktopUpdateBridge;
  };
}

/** 恒未激活的渠道快照（Web 形态下 `current-version` 的那一格；上游给的也是同一个恒值 store）。 */
const INACTIVE_CHANNEL: DesktopChannelSnapshot = { failed: false };
const INACTIVE_CHANNEL_STORE = {
  getSnapshot: (): DesktopChannelSnapshot => INACTIVE_CHANNEL,
  subscribe: (): (() => void) => () => {},
  set: (): void => {},
  update: (): void => {},
};

/** `settings.general.group` 的六组：id、排序、文案键、它声明给条目用的子位置、组件。 */
const GROUPS = [
  {
    id: "general",
    order: 10,
    key: "general.group.general",
    children: SettingsGeneralItemSlot,
    component: GeneralGroup,
  },
  {
    id: "display",
    order: 20,
    key: "general.group.display",
    children: SettingsGeneralGroupDisplayItemSlot,
    component: DisplayGroup,
  },
  {
    id: "interaction",
    order: 30,
    key: "general.group.interaction",
    children: SettingsGeneralGroupInteractionItemSlot,
    component: InteractionGroup,
  },
  {
    id: "notifications",
    order: 40,
    key: "general.group.notifications",
    children: SettingsGeneralGroupNotificationsItemSlot,
    component: NotificationsGroup,
  },
  {
    id: "data",
    order: 50,
    key: "general.group.data",
    children: SettingsGeneralGroupDataItemSlot,
    component: DataGroup,
  },
  {
    id: "updates",
    order: 60,
    key: "general.group.updates",
    children: SettingsGeneralGroupUpdatesItemSlot,
    component: UpdatesGroup,
  },
] as const;

/**
 * 一条注册项上的名字（`label` 可以是 thunk，上游 `resolveSlotLabel` 就是这一条）。
 * @param label - 注册项的 `label`。
 * @returns 文案；没有时是空串。
 */
function labelOf(label: string | (() => string) | undefined): string {
  return typeof label === "function" ? label() : (label ?? "");
}

/** `settings.open` 快捷键的声明（从注册面派生的类型，不引上游名）。 */
type OpenSettingsCommand = Parameters<ShortcutsClient["register"]>[0];

/** 各平台档位的缺省绑键（照上游 `ui-settings-general`：桌面三档 `mod+,`，Web 两档加 `alt`）。 */
const SETTINGS_OPEN_DEFAULTS: OpenSettingsCommand["defaults"] = {
  "desktop:macos": { code: "Comma", modifiers: ["primary"] },
  "desktop:windows": { code: "Comma", modifiers: ["primary"] },
  "desktop:linux": { code: "Comma", modifiers: ["primary"] },
  "web:macos": { code: "Comma", modifiers: ["primary", "alt"] },
  "web:windows": { code: "Comma", modifiers: ["primary", "alt"] },
};

/** 设置页的内容贡献行（只重放上游 `ui-settings-general` 的内容，不重放 dialog 壳）。 */
@Injectable()
export class SettingsContentSlots implements OnInit, OnDispose {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  private readonly locale: Locale = inject(Locale);

  private readonly localeRegistrar: LocaleRegistrar = inject(LocaleRegistrar);

  private readonly configForms: ConfigForms = inject(ConfigForms);

  private readonly connection: ClientConnection = inject(ClientConnection);

  /** 快捷键注册面（`settings.open`：与上游同一个命令 id、同一套缺省绑键）。 */
  private readonly shortcuts: ShortcutsClient = inject(ShortcutsClient);

  /** 路由行的对外面（可选：不装路由行时缺席 → 不注册这条快捷键，那一形态的入口是上游 `SettingsRoot`）。 */
  private readonly router = inject.optional(Router);

  /** 路由表值的装配期读口（可选：设置页地址从这张表派生，与入口按钮同一个函数）。 */
  private readonly pageRoutes = inject.optional(PageRouteTableRef);

  private readonly disposers: (() => void)[] = [];

  /** 装配期：注册字典、通用分节与六组、两条条目、徽章与两条 overlay。 */
  onInit(): void {
    const carrier = (globalThis as typeof globalThis & DesktopCarrier).dshDesktop;
    const desktopUpdate = new DesktopUpdateSource(
      carrier?.protocolVersion === 1 ? carrier.updates : undefined,
    );
    this.disposers.push(() => {
      desktopUpdate.dispose();
    });
    const channelBridge = carrier?.protocolVersion === 1 ? carrier.updates?.channels : undefined;
    const desktopChannel =
      channelBridge === undefined ? undefined : new DesktopChannelSource(channelBridge);
    if (desktopChannel !== undefined)
      this.disposers.push(() => {
        desktopChannel.dispose();
      });
    this.registerDictionary();
    this.registerGeneral(desktopChannel);
    this.registerBadge(desktopUpdate);
    if (desktopChannel !== undefined) this.registerDesktopChannel(desktopChannel, desktopUpdate);
    this.registerReleasePrompt();
    this.registerOpenShortcut();
  }

  /** 卸载：撤掉全部注册与两条桌面订阅。 */
  onDispose(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
  }

  /** `settings` 字典的数据（八份文案）：命名空间与键域来自 `SettingsDictionary`，令牌由 `provideSettingUi()` 的清单给。 */
  private registerDictionary(): void {
    this.disposers.push(
      this.localeRegistrar.register(SettingsDictionary, { zh, en, ja, es, fr, de, ru, pt }),
    );
  }

  /**
   * 通用分节、它的六组与组里的条目。
   * @param desktopChannel - 桌面渠道源（普通浏览器里是 `undefined`）。
   */
  private registerGeneral(desktopChannel: DesktopChannelSource | undefined): void {
    const t = this.localeRegistrar.bind(SettingsDictionary);
    for (const group of GROUPS) {
      this.disposers.push(
        this.slots.inject(GROUP_KEY, () =>
          registerAtRuntime(
            this.slots,
            {
              name: GROUP_KEY,
              id: group.id,
              order: group.order,
              // 文案是 thunk：组或字典变了由通用分节自己重算。
              label: () => t(group.key),
              children: childOf(group.children),
            },
            group.component,
          ),
        ),
      );
    }
    this.disposers.push(
      this.slots.inject(SECTION_KEY, () =>
        registerAtRuntime(
          this.slots,
          {
            name: SECTION_KEY,
            id: "general",
            order: 0,
            label: () => t("general.nav"),
            locale: NS,
            children: childOf(SettingsGeneralGroupSlot),
            inject: (): GeneralSectionInjected => this.generalSectionInjected(),
          },
          GeneralSection,
        ),
      ),
    );
    this.disposers.push(
      this.slots.inject(DISPLAY_ITEM_KEY, () =>
        registerAtRuntime(
          this.slots,
          {
            name: DISPLAY_ITEM_KEY,
            id: "developer-tools",
            order: 15,
            locale: NS,
            inject: (): DeveloperToolsRowInjected => this.developerToolsInjected(),
          },
          DeveloperToolsRow,
        ),
      ),
    );
    this.disposers.push(
      this.slots.inject(UPDATES_ITEM_KEY, () =>
        registerAtRuntime(
          this.slots,
          {
            name: UPDATES_ITEM_KEY,
            id: "current-version",
            order: 101,
            locale: NS,
            inject: (): CurrentVersionRowInjected => ({
              hooks: { channel: desktopChannel?.store ?? INACTIVE_CHANNEL_STORE },
              ...(desktopChannel === undefined
                ? {}
                : { unlock: () => desktopChannel.unlockNightly() }),
            }),
          },
          CurrentVersionRow,
        ),
      ),
    );
  }

  /**
   * 通用分节的组清单（按 `order` 升序；组或字典变了要重算）。
   * @returns 通用分节的注入面。
   */
  private generalSectionInjected(): GeneralSectionInjected {
    const slots = this.slots;
    const locale = this.locale;
    let version = -1;
    let revision = -1;
    let groups: readonly { id: string; label: string }[] = [];
    return {
      hooks: {
        groups: {
          getSnapshot: () => {
            const nextVersion = slots.getVersion(GROUP_KEY);
            const nextRevision = locale.getSnapshot().revision;
            if (version !== nextVersion || revision !== nextRevision) {
              version = nextVersion;
              revision = nextRevision;
              groups = slots
                .entriesOfSlot(GROUP_KEY)
                .toSorted(compareGroupOrder)
                .map((entry) => ({
                  id: entry.options.id ?? "",
                  label: labelOf(entry.options.label),
                }));
            }
            return groups;
          },
          subscribe: (listener: () => void) => {
            const offGroups = slots.subscribe(GROUP_KEY, listener);
            const offLocale = locale.subscribe(listener);
            return () => {
              offGroups();
              offLocale();
            };
          },
        },
      },
    };
  }

  /**
   * `developer-tools` 的注入面：开关快照与写入（写通后按上游那一份记一次埋点，本仓没有埋点面）。
   * @returns 条目注入面。
   */
  private developerToolsInjected(): DeveloperToolsRowInjected {
    return {
      hooks: { developerTools: this.configForms.developerTools.enabled },
      setEnabled: async (enabled) => {
        await this.configForms.developerTools.setEnabled(enabled);
      },
    };
  }

  /**
   * `sidebar.toggle.badge` 的更新徽章（桌面桥与连接状态两条快照）。
   * @param desktopUpdate - 桌面更新源。
   */
  private registerBadge(desktopUpdate: DesktopUpdateSource): void {
    this.disposers.push(
      this.slots.inject(BADGE_KEY, () =>
        registerAtRuntime(
          this.slots,
          {
            name: BADGE_KEY,
            locale: NS,
            inject: () => ({
              hooks: { desktopUpdate: desktopUpdate.store, connectionState: this.connection.state },
            }),
          },
          DesktopUpdateBadge,
        ),
      ),
    );
  }

  /**
   * 桌面渠道那一半（桌面桥在位时才注册）：渠道选择条目与它的 toast。
   * @param desktopChannel - 桌面渠道源。
   * @param desktopUpdate - 桌面更新源（toast 的「打开配置」用它）。
   */
  private registerDesktopChannel(
    desktopChannel: DesktopChannelSource,
    desktopUpdate: DesktopUpdateSource,
  ): void {
    this.disposers.push(
      this.slots.inject(UPDATES_ITEM_KEY, () =>
        registerAtRuntime(
          this.slots,
          {
            name: UPDATES_ITEM_KEY,
            id: "desktop-update-channel",
            order: 100,
            locale: NS,
            inject: () => ({
              hooks: { channel: desktopChannel.store },
              select: (value: "nightly" | "stable" | "develop") => desktopChannel.select(value),
            }),
          },
          DesktopChannelRow,
        ),
      ),
    );
    this.disposers.push(
      this.slots.inject(OVERLAY_KEY, () =>
        registerAtRuntime(
          this.slots,
          {
            name: OVERLAY_KEY,
            id: "desktop-channel-toast",
            locale: NS,
            inject: () => ({
              hooks: { channel: desktopChannel.store },
              dismiss: (sequence: number) => {
                desktopChannel.dismissNotice(sequence);
              },
              openConfiguration: () => {
                desktopUpdate.open();
              },
            }),
          },
          DesktopChannelToast,
        ),
      ),
    );
  }

  /**
   * `settings.open` 快捷键：定义照上游 `ui-settings-general`（命令 id、别名、缺省绑键与放行语义一致），
   * `run` 改为导航到设置页（本仓设置是 `main` 的一页，不是 dialog）。
   *
   * **不装路由行时不注册**：那一形态装的是上游 `SettingsRoot`，它自己注册这条。
   */
  private registerOpenShortcut(): void {
    if (this.router === undefined) return;
    const t = this.localeRegistrar.bind(SettingsDictionary);
    this.disposers.push(
      this.shortcuts.register({
        id: SETTINGS_OPEN_SHORTCUT,
        label: () => t("shortcut.open"),
        aliases: ["settings", "preferences"],
        defaults: SETTINGS_OPEN_DEFAULTS,
        regions: ["page", "editable", "terminal"],
        modals: ["settings"],
        resolve: ({ modal }) => {
          if (modal !== null && modal !== "settings") return { status: "blocked", reason: "modal" };
          return {
            status: "handled",
            run: () => {
              this.openSettingsPage();
            },
          };
        },
      }),
    );
  }

  /** 导航到设置页（地址由路由表里 `settings` 那条的 `path` 派生；表里没有那条就不猜地址）。 */
  private openSettingsPage(): void {
    const address = settingsAddress(this.pageRoutes, defaultSettingsSection(this.slots));
    if (address === undefined) return;
    this.router?.push(address);
  }

  /** `shell.overlay` 的宿主版本变更提示（模块系统面降级为占位面）。 */
  private registerReleasePrompt(): void {
    const injected = (): HostReleasePromptInjected => ({
      dismissRelease: () => {
        MODULES_PLACEHOLDER.entries.dismissRelease();
      },
      reloadPage: () => {
        globalThis.location.reload();
      },
      hooks: { releaseChange: MODULES_PLACEHOLDER.entries.releaseChange },
    });
    this.disposers.push(
      this.slots.inject(OVERLAY_KEY, () =>
        registerAtRuntime(
          this.slots,
          {
            name: OVERLAY_KEY,
            id: "host-release-change",
            locale: NS,
            inject: injected,
          },
          HostReleasePrompt,
        ),
      ),
    );
  }
}

/** 占位 occupant：只带 `sidebar.settings` 的子位置声明，不渲染任何东西（那一格由入口座位渲染）。 */
function EmptyOccupant(): null {
  return null;
}

/**
 * `sidebar.settings` 的**子位置声明行**：8 个子位置（`settings.launcher` / `settings.notice` / `settings.trigger` /
 * `settings.header` / `settings.action` / `settings.close` / `settings.section.icon` / `settings.onboarding`）挂在
 * 这个位置的 occupant 注册上——上游是 `SettingsRoot` 带的 children，而本仓不装那个 dialog 壳。
 *
 * 这条注册只声明位置、不渲染（`priority: 1`，永远被入口座位与上游那一格影子）：缺它时往这些位置注册的行
 * 会失去条目（如分节图标 `settings.section.icon`）。
 */
@Injectable()
export class SettingsSidebarSlots implements OnInit, OnDispose {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  private dispose: (() => void) | undefined;

  /** 装配期：在 `sidebar.settings` 上注册占位 occupant 并声明 8 个子位置。 */
  onInit(): void {
    this.dispose = this.slots.inject(SIDEBAR_SETTINGS_KEY, () =>
      registerAtRuntime(
        this.slots,
        {
          name: SIDEBAR_SETTINGS_KEY,
          priority: 1,
          // 8 个子位置的键与 kind / scope / inline 全从生成物的位置类取（`settings.section.icon` 带 `inline`）。
          children: {
            ...childOf(SettingsLauncherSlot),
            ...childOf(SettingsNoticeSlot),
            ...childOf(SettingsTriggerSlot),
            ...childOf(SettingsHeaderSlot),
            ...childOf(SettingsActionSlot),
            ...childOf(SettingsCloseSlot),
            ...childOf(SettingsSectionIconSlot),
            ...childOf(SettingsOnboardingSlot),
          },
        },
        EmptyOccupant,
      ),
    );
  }

  /** 卸载：撤掉这条注册（它的子位置声明随之撤掉）。 */
  onDispose(): void {
    this.dispose?.();
    this.dispose = undefined;
  }
}

/** zephyr 形态的那几行（切回上游形态时整组剔掉）。 */
const ZEPHYR_SHAPE_ROWS: readonly ProviderEntry[] = [
  SettingsPageSeat,
  SettingsSectionViewRow,
  SettingsContentSlots,
  SettingsSidebarSlots,
  SettingsEntrySeat,
];

/**
 * 切回**上游形态**的装配 feature（不装路由行的装配用它）：剔掉 zephyr 形态那几行，换回上游
 * `SettingsGeneralSlots`（它一次注册内容与 dialog 壳，并自己注册 `settings.section.view` 工厂——与
 * `SettingsSectionViewRow` 同 key，只能二选一）。
 *
 * 用法：`provideSettingUi(upstreamSettingsShell)`；zephyr 形态是 `provideSettingUi()`。
 */
export const upstreamSettingsShell: ProviderFeature = {
  apply: (list) => [
    ...list.filter((entry) => !ZEPHYR_SHAPE_ROWS.some((row) => Object.is(entry, row))),
    SettingsGeneralSlots,
  ],
};
