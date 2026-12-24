// 侧栏设置入口的座位：注册在 `sidebar.panellist`（新会话下面那一列面板行的位置，与上游「插件」同一格），
// 条目 id 取 `settings`（与 `main` 的 `settings` 条目同名：点它 `layout.selectPanel` 切到设置页那一格）、
// 文案取 `SettingsDictionary` 令牌、图标是齿轮；不装路由行时这座位不影子（上游形态的设置入口是 `SettingsRoot`）。
// `settings.open` 快捷键仍由 `SettingsContentSlots` 注册（命令 id / 缺省 `mod+,` / 推 `/settings/<缺省分节>`）。
import { bootstrapApplication, Injectable, stub, without } from "@morlay/zephyr";
import { ClientConnection, ConfigFormsInMemory } from "@morlay/zephyr-app/ui";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { provideAbsentScope } from "@morlay/zephyr-ui/testing";
import { dictionaryTranslateOf } from "@morlay/zephyr-ui/contract";
import {
  LayoutDefault,
  SettingsSectionViewRow,
  ShortcutsDefault,
  provideUi,
} from "@morlay/zephyr-ui/ui";
import {
  PageRouteTableRef,
  ROOT_PAGE_PATH,
  Router,
  ShortcutCommandIdOf,
  ShortcutsClient,
  SlotsClient as Slots,
  type PageRouteTable,
  type RouterMatch,
  type RouterQueryZone,
} from "@morlay/zephyr-ui/contract";
import type { PropsRenderSlots } from "@deepseek-ai/dsh-client-ui-slots/client";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { onTestFinished, vi } from "vitest";
import { SettingsContentSlots } from "../settings-content-slots.ts";
import { SettingsDictionary } from "../settings-dictionary.ts";
import { SettingsEntrySeat } from "../settings-general-slots.tsx";

/**
 * 上游 `locale` / `theme` 的 `inject` 名单里点了 `remote` 的名：真装配由 `@morlay/zephyr-app` 的
 * `RemoteDefault` 行提供。本 spec 不读它，只要它在 cordis store 里有名字。
 */
@Injectable({ name: "remote" })
class RemoteStub {}

/** `Router` 契约的测试面：记下快捷键请求的地址（地址的写入与规范化是路由行的事）。 */
class RecordingRouter extends Router {
  readonly pushed: string[] = [];

  match(): RouterMatch | undefined {
    return undefined;
  }

  onChange(): () => void {
    return () => {};
  }

  query(): RouterQueryZone {
    return { read: () => undefined, write: () => {}, entries: () => ({}) };
  }

  push(path: string): void {
    this.pushed.push(path);
  }

  replace(_path: string): void {}

  subscribeApplied(): () => void {
    return () => {};
  }
}

/**
 * `sidebar.panellist` 的父 occupant 替身（上游 `ui-sidebar` 的侧栏骨架）：它声明这个位置并把它渲染出来。
 * @param props - 根位置的 props（子位置的 `renderSlot` 由渲染器给）。
 * @returns 子位置节点。
 */
function SidebarOwnerStub(props: PropsRenderSlots<"sidebar.panellist">): ReactNode {
  return props.renderSlot("sidebar.panellist", { size: 20, active: true }, { only: "settings" });
}

/** 快捷键注册面收的命令声明（从 `ShortcutsClient.register` 派生，不引上游名）。 */
type ShortcutCommand = Parameters<ShortcutsClient["register"]>[0];

/** 快捷键目录的一行（`ShortcutsClient.catalog` 的快照元素）。 */
type CatalogRow = ReturnType<ShortcutsClient["catalog"]["getSnapshot"]>[number];

/** 快捷键目录里 `settings.open` 那一行（快捷键测试用它判 `settings.open`）。 */
const OPEN_SETTINGS_ROW: CatalogRow = {
  id: ShortcutCommandIdOf("settings.open"),
  label: "打开设置",
  aliases: ["settings", "preferences"],
  keys: ["⌘", ","],
  aria: "Meta+,",
  binding: null,
  modified: false,
  conflicts: [],
  issue: null,
};

/** 一次装配的句柄。 */
interface Mounted {
  readonly slots: Slots;
  readonly router: RecordingRouter;
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  /** 快捷键注册面收到的命令声明（`settings.open` 那一条）。 */
  readonly commands: readonly ShortcutCommand[];
}

/** 路由表值（`settings.open` 的地址从这张表派生：`key: "settings"` 那条的 `path`）。 */
const TABLE: PageRouteTable = [
  { path: ROOT_PAGE_PATH, key: "conversation" },
  { path: "/settings/{domain}", key: "settings" },
];

/** 装配的可选项。 */
interface MountOptions {
  /** 是否装内容重放行（`SettingsContentSlots`：注册 `general` 分节与 `settings.open` 快捷键）。 */
  readonly withContent?: boolean;
  /** 是否装设置面字典的令牌（缺省装；false 用来钉「没令牌时装配就红」）。 */
  readonly withDictionary?: boolean;
  /** 路由表值（缺省 `TABLE`）。 */
  readonly table?: PageRouteTable;
}

/**
 * 装配：UI 机制（不含布局壳）+ 分节视图行 + 入口座位 + 字典令牌；`withRouter` 控制装不装路由行的 `Router` 令牌。
 * @param withRouter - 是否装 `Router` 令牌（不装 = 不装路由行那一形态）。
 * @param options - 分节行与是否装字典令牌。
 * @returns 装配句柄。
 */
async function mount(withRouter: boolean, options: MountOptions = {}): Promise<Mounted> {
  const { withContent = true, withDictionary = true, table = TABLE } = options;
  const router = new RecordingRouter();
  const commands: ShortcutCommand[] = [];
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsInMemory,
      RemoteStub,
      ...provideUi(without(LayoutDefault), without(ShortcutsDefault)),
      {
        provide: ShortcutsClient,
        useValue: stub(ShortcutsClient, {
          catalog: { getSnapshot: () => [OPEN_SETTINGS_ROW], subscribe: () => () => {} },
          register: (command) => {
            commands.push(command);
            return () => {};
          },
        }),
      },
      {
        provide: ClientConnection,
        useValue: { state: { getSnapshot: () => "connected", subscribe: () => () => {} } },
      },
      ...provideAbsentScope(),
      ...(withRouter
        ? [
            { provide: Router, useValue: router },
            { provide: PageRouteTableRef, useValue: { table } },
          ]
        : []),
      ...(withDictionary
        ? [{ provide: SettingsDictionary, useFactory: dictionaryTranslateOf(SettingsDictionary) }]
        : []),
      SettingsSectionViewRow,
      ...(withContent ? [SettingsContentSlots] : []),
      SettingsEntrySeat,
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
  });
  const slots = app.get(Slots);
  // 位置由父条目的 `children` 声明（生产里是上游 `ui-sidebar` 的侧栏骨架）；这里用一个最小的 root 替身声明它。
  slots.register(
    {
      name: "root",
      children: { "sidebar.panellist": { kind: "list", scope: "root" } },
    },
    SidebarOwnerStub,
  );
  await vi.waitFor(() => {
    expect(slots.entries("sidebar.panellist"), "入口座位要等到声明之后才注册").toHaveLength(
      withRouter ? 1 : 0,
    );
  });
  return { slots, router, app, commands };
}

describe("侧栏设置入口注册在 sidebar.panellist", () => {
  test("条目 id 是 `settings`（与 main 的 settings 条目同名）、位次 2、文案取字典、渲染齿轮图标", async () => {
    const { slots, app } = await mount(true);
    const entries = slots.entries("sidebar.panellist");
    expect(entries).toHaveLength(1);
    const options = entries[0]?.options;
    expect(options?.id, "点它 selectPanel('settings') 才能切到设置页那一格").toBe("settings");
    expect(options?.order).toBe(2);
    const label = options?.label;
    expect(typeof label === "function" ? label() : label, "可访问名走字典（不是硬编码文案）").toBe(
      app.get(SettingsDictionary).t("trigger"),
    );
    const view = render(<>{slots.renderSlot("root", {})}</>);
    expect(
      view.container.querySelector('svg[data-icon="dsw-icon-settings-outline-medium"]'),
      "面板行要渲出齿轮图标（与上游同一个符号）",
    ).not.toBeNull();
    view.unmount();
  });

  test("`settings.section` 里的分节注册得上（内容重放行注册上游的 `general` 分节）", async () => {
    const { slots } = await mount(true);
    await vi.waitFor(() => {
      expect(
        slots.entries("settings.section").map((entry) => entry.options.id),
        "settings.section 里要有分节条目",
      ).toEqual(["general"]);
    });
  });

  test("`settings.open` 快捷键进注册表：缺省 `mod+,`，`run` 把设置页地址推给路由", async () => {
    const { commands, router } = await mount(true);
    const command = commands.find((row) => row.id === ShortcutCommandIdOf("settings.open"));
    expect(command, "settings.open 没注册").toBeDefined();
    expect(command?.aliases, "别名照上游").toEqual(["settings", "preferences"]);
    expect(command?.defaults["desktop:macos"], "桌面档是 mod+,").toEqual({
      code: "Comma",
      modifiers: ["primary"],
    });
    expect(command?.defaults["web:macos"], "Web 档加 alt").toEqual({
      code: "Comma",
      modifiers: ["primary", "alt"],
    });
    expect(
      command?.resolve({ region: "page", modal: "sidebar", target: null }),
      "别的弹层在场时不抢键",
    ).toEqual({ status: "blocked", reason: "modal" });
    const resolution = command?.resolve({ region: "page", modal: null, target: null });
    expect(resolution?.status, "没有弹层时应当是 handled").toBe("handled");
    if (resolution?.status === "handled") resolution.run();
    expect(router.pushed, "快捷键推 `/settings/<缺省分节>`").toEqual(["/settings/general"]);
  });

  test("不装路由行（没有 `Router` 令牌）：入口座位不注册，也不注册 `settings.open`", async () => {
    const { commands, slots } = await mount(false);
    expect(commands, "没有 Router 时不该注册 settings.open").toEqual([]);
    expect(slots.entries("sidebar.panellist"), "入口座位不影子").toHaveLength(0);
  });

  test("没装设置面字典的令牌：装配期就红（依赖是显式的，不靠兄弟行顺手注册）", async () => {
    await expect(mount(true, { withDictionary: false })).rejects.toThrow(
      "没有提供者：zephyr-settings-dictionary",
    );
  });
});
