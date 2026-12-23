// 旁支会话（`/side`）的浏览器半：**本仓重写行**（不再 `fromCordis` 上游整行、不再深引上游组件）。
//
// 这一行只做两件事（组件与通知在三座位，见 `sidechat/sidechat.view.tsx`；控制面在 `sidechat/sidechat.control.ts`）：
// 注册 `sidechat` 字典的数据（八语言），以及 `/side` 命令与 `sidechat.new` 快捷键（照上游调用面）。
// 侧边会话的右栏页签归 `session://<id>`（`conversation/session-side-tab.tsx` 的 provider 与 `kind=session` tab）；
// 归档、改名、guide、活动分节与三条右键菜单都不在本仓。
import { IconQueueOutlineRegular } from "@deepseek-ai/dsh-client-ui-primitives/client";
import {
  inject,
  Injectable,
  provide,
  type OnDispose,
  type OnInit,
  type ProviderList,
} from "@morlay/zephyr";
import { CommandUiClient } from "@morlay/dsh-command/contract";
import {
  dictionaryTranslateOf,
  LocaleRegistrar,
  ShortcutCommandIdOf,
  ShortcutsClient,
  SidebarRight,
} from "@morlay/zephyr-ui/contract";
import { SidechatEndpointClient } from "./sidechat.endpoint.client.ts";
import { SidechatControl } from "./sidechat/sidechat.control.ts";
import {
  SIDECHAT_LOCALES,
  SidechatDictionary,
  type SidechatKey,
} from "./sidechat/sidechat.locales.ts";
import {
  SidechatInsertSeat,
  SidechatNoticeSeat,
  SidechatSelectionSeat,
} from "./sidechat/sidechat.view.tsx";

/** 旁支会话的快捷键命令 id（与上游 `ui-sidechat` 同一个字符串 `sidechat.new`）。 */
const SIDECHAT_SHORTCUT = ShortcutCommandIdOf("sidechat.new");

/** 旁支会话的行：字典数据、`/side` 命令与 `sidechat.new` 快捷键。 */
@Injectable()
export class SidechatSlots implements OnInit, OnDispose {
  private readonly localeRegistrar: LocaleRegistrar = inject(LocaleRegistrar);

  private readonly commandUi: CommandUiClient = inject(CommandUiClient);

  private readonly shortcuts: ShortcutsClient = inject(ShortcutsClient);

  private readonly sidebarRight: SidebarRight = inject(SidebarRight);

  private readonly control: SidechatControl = inject(SidechatControl);

  /** 字典令牌（`.t` 读经 `LocaleRegistrar` 注册的那份数据）。 */
  private readonly dictionary: SidechatDictionary = inject(SidechatDictionary);

  private readonly disposers: (() => void)[] = [];

  /** 装配期：注册字典数据、`/side` 命令与快捷键（三件都随行撤销）。 */
  onInit(): void {
    this.disposers.push(this.localeRegistrar.register(SidechatDictionary, SIDECHAT_LOCALES));
    const t = (key: SidechatKey): string => this.dictionary.t(key);
    this.disposers.push(
      this.commandUi.register({
        name: "side",
        label: () => t("command"),
        description: () => t("command.description"),
        icon: IconQueueOutlineRegular,
        available: () => true,
        ui: {
          kind: "action",
          run: (session) => {
            void this.control.fork(session.sessionId);
          },
        },
      }),
    );
    const defaultShortcut = { code: "KeyS", modifiers: ["primary", "alt"] } as const;
    this.disposers.push(
      this.shortcuts.register({
        id: SIDECHAT_SHORTCUT,
        label: () => t("title"),
        aliases: ["side conversation", "sidechat", "side"],
        regions: ["page", "editable", "terminal"],
        modals: [],
        defaults: {
          "desktop:macos": defaultShortcut,
          "desktop:windows": defaultShortcut,
          "desktop:linux": defaultShortcut,
          "web:macos": defaultShortcut,
          "web:windows": defaultShortcut,
        },
        resolve: ({ target: element }) => {
          const target = this.sidebarRight.commandTarget(element);
          if (target === undefined) return { status: "blocked", reason: t("shortcut.noSession") };
          return {
            status: "handled",
            run: () => {
              this.control.forkFromTarget(target);
            },
          };
        },
      }),
    );
  }

  /** 卸载：撤掉三件注册。 */
  onDispose(): void {
    for (const off of this.disposers.splice(0)) off();
  }
}

/**
 * 旁支会话（`/side`）的行与三个座位。
 * @returns provider 清单。
 */
export function provideSidechatUi(): ProviderList {
  return provide([
    SidechatEndpointClient,
    { provide: SidechatDictionary, useFactory: dictionaryTranslateOf(SidechatDictionary) },
    SidechatControl,
    SidechatSlots,
    SidechatNoticeSeat,
    SidechatInsertSeat,
    SidechatSelectionSeat,
  ])();
}
