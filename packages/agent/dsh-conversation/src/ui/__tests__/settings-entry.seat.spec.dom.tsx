// 侧栏设置入口座位：点后走**页面导航**（`/settings/<第一个分节>`），不打开 dialog；
// 不装路由行（没有 `Router` 令牌）时这座位**不影子**，`sidebar.settings` 留给别的 occupant；
// 文案取 `SettingsDictionary` 令牌（清单给令牌、内容重放行注册数据）——没装令牌时装配就红；
// 按钮带齿轮图标与快捷键提示（读快捷键目录里 `settings.open` 那一行），快捷键本身由
// `SettingsContentSlots` 注册（命令 id / 缺省 `mod+,` / 放行语义照上游 `ui-settings-general`）。
//
// 装配：真 `provideUi(without(LayoutDefault))` + 真 `SettingsSectionViewRow` + 上游 `locale` 行；
// `Router` 是契约面替身（本 spec 的被测面是「入口请求哪条地址」，地址由路由行写），
// `sidebar.settings` 的父 occupant（上游 `ui-sidebar` 的 `SidebarRoot`）只替「它渲染这个位置」。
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
import { fireEvent, render } from "@testing-library/react";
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

/** `Router` 契约的测试面：记下入口请求的地址（地址的写入与规范化是路由行的事）。 */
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
 * `sidebar.settings` 的父 occupant 替身（上游 `ui-sidebar` 的侧栏骨架）：它做两件事——
 * 声明这个子位置，并在渲染时把它渲染出来。
 * @param props - 根位置的 props（子位置的 `renderSlot` 由渲染器给）。
 * @returns 子位置节点。
 */
function SidebarOwnerStub(props: PropsRenderSlots<"sidebar.settings">): ReactNode {
  return props.renderSlot("sidebar.settings", { wide: true });
}

/** 快捷键注册面收的命令声明（从 `ShortcutsClient.register` 派生，不引上游名）。 */
type ShortcutCommand = Parameters<ShortcutsClient["register"]>[0];

/** 快捷键目录的一行（`ShortcutsClient.catalog` 的快照元素）。 */
type CatalogRow = ReturnType<ShortcutsClient["catalog"]["getSnapshot"]>[number];

/** 快捷键目录里 `settings.open` 那一行（入口的 `aria-keyshortcuts` 与 `title` 从它读）。 */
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

/** 路由表值（入口的地址从这张表派生：`key: "settings"` 那条的 `path`）。 */
const TABLE: PageRouteTable = [
  { path: ROOT_PAGE_PATH, key: "conversation" },
  { path: "/settings/{section}", key: "settings" },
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
      // 快捷键注册面用替身（真实现的平台检测在 jsdom 里给不出绑键，`settings.open` 的
      // `aria-keyshortcuts` 与 `title` 就没法判）；目录里只有 `settings.open` 那一行。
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
      // 内容重放行（`SettingsContentSlots`）读连接状态；本 spec 不判它，给一条已连接快照。
      {
        provide: ClientConnection,
        useValue: { state: { getSnapshot: () => "connected", subscribe: () => () => {} } },
      },
      ...provideAbsentScope(),
      ...(withRouter
        ? [
            { provide: Router, useValue: router },
            // 路由表值的读口与 `Router` 同一张清单给：入口的地址从表里 `key: "settings"` 那条的 `path` 派生。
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
      children: { "sidebar.settings": { kind: "single", scope: "root" } },
    },
    SidebarOwnerStub,
  );
  // `@Seat` 与内容行的注册都走 `slots.inject(name, …)`（等位置声明 + 微任务），等它们落地。
  await vi.waitFor(() => {
    expect(slots.entries("sidebar.settings"), "入口座位要等到声明之后才注册").toHaveLength(
      withRouter ? 1 : 0,
    );
  });
  return { slots, router, app, commands };
}

describe("侧栏设置入口走页面导航", () => {
  test("点入口：请求 `/settings/<第一个分节>`，控件可访问名取自字典，页面里不出现 `aria-modal`", async () => {
    const { slots, router, app } = await mount(true);
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const entry = view.container.querySelector('[data-settings-entry-role="entry"]');
    expect(entry, "侧栏设置入口应渲出来").not.toBeNull();
    expect(entry?.getAttribute("data-role"), "入口是 zephyr-ui 的按钮控件").toBe("button");
    expect(entry?.getAttribute("aria-label"), "可访问名走字典（不是硬编码文案）").toBe(
      app.get(SettingsDictionary).t("trigger"),
    );
    if (entry !== null) fireEvent.click(entry);
    expect(router.pushed, "入口点后应导航到第一个分节").toEqual(["/settings/general"]);
    expect(document.body.querySelector("[aria-modal]"), "不打开 dialog").toBeNull();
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

  test("注册表里还没有分节时按 `/settings` 导航（缺分节由路由行规范化）", async () => {
    const { slots, router } = await mount(true, { withContent: false });
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const entry = view.container.querySelector('[data-settings-entry-role="entry"]');
    if (entry === null) throw new Error("侧栏设置入口没有渲出来");
    fireEvent.click(entry);
    expect(router.pushed).toEqual(["/settings"]);
  });

  test("路由表把设置那条的 path 改了：入口推出新地址（不写死 `/settings/{section}`）", async () => {
    const { slots, router } = await mount(true, {
      table: [
        { path: ROOT_PAGE_PATH, key: "conversation" },
        { path: "/prefs/{section}", key: "settings" },
      ],
    });
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const entry = view.container.querySelector('[data-settings-entry-role="entry"]');
    if (entry === null) throw new Error("侧栏设置入口没有渲出来");
    fireEvent.click(entry);
    expect(router.pushed).toEqual(["/prefs/general"]);
  });

  test("路由表里没有设置那条：入口不推地址（地址不写死）", async () => {
    const { slots, router } = await mount(true, {
      table: [{ path: ROOT_PAGE_PATH, key: "conversation" }],
    });
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const entry = view.container.querySelector('[data-settings-entry-role="entry"]');
    if (entry === null) throw new Error("侧栏设置入口没有渲出来");
    fireEvent.click(entry);
    expect(router.pushed).toEqual([]);
  });

  test("不装路由行（没有 `Router` 令牌）：入口座位不注册，`sidebar.settings` 留给上游", async () => {
    const { slots } = await mount(false);
    expect(
      slots.entries("sidebar.settings"),
      "没有 Router 令牌时我们这座位不该影子上游入口",
    ).toHaveLength(0);
  });

  test("没装设置面字典的令牌：装配期就红（依赖是显式的，不靠兄弟行顺手注册）", async () => {
    await expect(mount(true, { withDictionary: false })).rejects.toThrow(
      "没有提供者：zephyr-settings-dictionary",
    );
  });

  test("入口带齿轮图标、`aria-keyshortcuts` 与 `title` 快捷键提示（都读快捷键目录那一行）", async () => {
    const { slots } = await mount(true);
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const entry = view.container.querySelector('[data-settings-entry-role="entry"]');
    expect(entry, "侧栏设置入口应渲出来").not.toBeNull();
    expect(
      entry?.querySelector('svg[data-icon="dsw-icon-settings-outline-medium"]'),
      "入口没渲出齿轮图标（图标与上游同一个符号）",
    ).not.toBeNull();
    expect(entry?.getAttribute("aria-keyshortcuts"), "无障碍快捷键没接上").toBe("Meta+,");
    expect(entry?.getAttribute("title"), "title 提示里没有 keycaps").toContain("⌘,");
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
    expect(router.pushed, "快捷键与入口按钮推同一条地址").toEqual(["/settings/general"]);
  });

  test("不装路由行（没有 `Router` 令牌）：不注册 `settings.open`（那一形态的入口是上游 `SettingsRoot`）", async () => {
    const { commands, slots } = await mount(false);
    expect(commands, "没有 Router 时不该注册 settings.open").toEqual([]);
    expect(slots.entries("sidebar.settings"), "入口座位仍不影子").toHaveLength(0);
  });
});
