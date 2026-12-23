// 右栏座位（归会话域）：`rightbar` 的 occupant 是**本仓容器**（`rightbar-container.tsx`：只渲 `rightbar.session` 那一段），
// `rightbar.session` 的 occupant 仍直接渲染上游 `RightbarSeat`（tab 栏、dockkit 的 pane、拆分布局与标签条都是上游的）。
//
// 之前不敢用的原因是它们依赖 `sessions`；现在座位本来就在会话域（`inject(SessionController)`），那个阻塞消失。
// 我们只做装配：`SidebarSessionViews`（每会话 reference）、store（控制器 adopt 的那一份）、`SidebarRightInjected`、
// guide 的类型与正文/标题注册、角位 `ExpandButton`。壳内的一切（dockkit 的 pane、拆分布局、标签条）都是上游的。
import type { SidebarRightTabRegistry } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/tab-registry.ts";
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";

import { createSidebarRightStore } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/stores.ts";
import { clearSidebarLayout } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/persistence.ts";
import { defaultSeed } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/contract/seed.ts";
import {
  RightbarSeat,
  type SidebarRightInjected,
} from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/shell/SidebarRight.tsx";
import { brandString } from "@deepseek-ai/dsh-brand";
import type { SessionReference } from "@deepseek-ai/dsh-api-session-controller/client";
import { ExpandButton } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/shell/ExpandButton.tsx";
import {
  GuideBody,
  type GuideInjected,
} from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/tabs/guide/GuideBody.tsx";
import { GuideTitle } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/tabs/guide/GuideTitle.tsx";
import {
  GUIDE_ID,
  guideDefinition,
} from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/tabs/guide/definition.ts";
import { createGuidePins } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/tabs/guide/guide-pins.ts";
import {
  guideTabInfoFactory,
  tabInfoFactory,
} from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/tab-info.ts";
import { SidebarSessionViews } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/session-views.ts";
import { RightbarContainer } from "./rightbar-container.tsx";
import { SessionController } from "@morlay/dsh-conversation/contract";
import {
  ContextMenusClient,
  LayoutClient,
  Locale,
  ShortcutsClient,
  Slots,
  SidebarRight,
  SidebarRightSurfaces,
  SidebarRightTabs,
  SidebarRightTabsHandle,
} from "@morlay/zephyr-ui/contract";

/** 上游的 tab 身份（品牌类型）：从上游注入面的签名派生，不另引一个包只为这个名字。 */
type TabId = Parameters<SidebarRightInjected["closeTab"]>[0];

/** 上游的 pane 身份（品牌类型），同上。 */
type PaneId = Parameters<SidebarRightInjected["splitPane"]>[0];

/**
 * keyed 容器的键 → 上游 `TabId`。
 *
 * `keyedHooks.tabNavigation` 给的是**裸字符串**（容器按 tab 记录的 id 索引），而 tab 域要品牌化的
 * `TabId`。品牌只在编译期（上游 `brandString` 就是 `value as T`），运行期无从校验——所以铸造收在
 * 这一处，调用点不再 `as never` 中转。空键说明容器的键不是 tab id，那是装配问题，当场抛。
 * @param key - keyed 容器的键。
 * @returns 品牌化后的 tab 身份。
 */
function tabIdOf(key: string): TabId {
  if (key === "") throw new Error("右栏 keyed 容器的键为空：它不是 tab id");
  return brandString<TabId>(key);
}

/**
 * 裸字符串 → 上游 `PaneId`。
 *
 * 反向的一跳：我们的 `SidebarRightSurfaces.measureRoom` 只声明了 `(paneId: string) => boolean`（框架层不认识
 * dockkit 的 id），而上游判据收品牌化的 `PaneId`；控制器喂进来的正是布局里的 pane id，所以铸一次。
 * @param paneId - 从布局取到的 pane id。
 * @returns 品牌化后的 pane 身份。
 */
function paneIdOf(paneId: string): PaneId {
  return brandString<PaneId>(paneId);
}

/** 上游右栏文案命名空间（组件内部的 `t` 都读它，字典由框架的 `SidebarRightDefault` 注册）。 */
const NS = "sidebarRight";

/** 右栏座位装配行：两个座位 + 角位按钮 + guide 的类型/正文/标题，全部是上游组件。 */
@Injectable()
export class RightbarSeats implements OnInit, OnDispose {
  private readonly slots = inject(Slots);

  /** 投影面（上游 `sidebarRight` 控制器）：`mounted` / `close` / `openTab` / `tabDomain` 这些上游成员。 */
  private readonly row = inject(SidebarRight);

  /**
   * 本层扩展面（`surfaceOf` / `measureRoom` / `reportAutoFullscreen`）：上游控制器面上没有这三个，
   * 它们是另立的独立契约（红线④方向②），由框架的适配行桥接同一份控制器实例。
   */
  private readonly surfaces = inject(SidebarRightSurfaces);

  /** 类型注册面（上游投影）：注册 / 清单 / 订阅 / `guide` / `get` 都从它读。 */
  private readonly tabs = inject(SidebarRightTabs);

  /**
   * 内核句柄（`SidebarRightTabsHandle`，我们这层的独立契约，**不是** `SidebarRightTabs` 上的 `face`）。
   *
   * 为什么不读契约上的 `face`：那个契约与上游 `sidebarRightTabs` 同名，dsh 形态下 `inject` 拿到的是
   * **上游注册表实例**，我们多加的成员在那里是 `undefined`——类型上看不出来，真机上是渲染期
   * `Cannot read properties of undefined (reading 'guide')`（`registerDynamic` 同一形态）。
   *
   * **可选注入 + 装配期 fail loud**（不静默退化）：本行的前置是装配里装了 `provideSidebarRight()`
   * （它给出右栏内核与控制器）。缺它时每会话 store 没有「默认页」的来源，右栏会**空着且不报错**——
   * 那正是右栏排查了八轮的那个坑。所以宁可在这里抛（文案直指漏装哪一条），也不返回空 store。
   */
  private readonly handle = inject.optional(SidebarRightTabsHandle);

  private readonly sessions = inject(SessionController);

  private readonly locale = inject(Locale);

  private readonly shortcuts = inject(ShortcutsClient);

  /** 布局面（上游 `ILayout` 的投影）：右栏的两个呈现动作 `openRightbar` / `closeRightbar` 在契约上。 */
  private readonly layout = inject(LayoutClient);

  private readonly contextMenus = inject(ContextMenusClient);

  /** 每个会话一个独立视图（reference 的 retain/release 由它管）。 */
  private views: SidebarSessionViews | undefined;

  /** guide 卡片的钉住状态。 */
  private readonly pins = createGuidePins();

  /**
   * 内核实例（句柄给的上游注册表）。**只在 `onInit` 之后读**：句柄缺失在校验处已经抛了。
   *
   * `defaultSeed` 的入参类型是上游**类**（带私有成员，契约结构上赋不过去），所以这一跳必须走句柄，
   * 不能直接传 `this.tabs`。
   */
  private get kernel(): SidebarRightTabRegistry {
    const handle = this.handle;
    if (handle === undefined) {
      throw new Error(
        "rightbar 座位缺 SidebarRightTabsHandle：装配里漏了 provideSidebarRight()" +
          "（每会话 store 的默认页要从右栏内核读，缺它右栏会空着且不报错）",
      );
    }
    return handle.face;
  }

  /** 交给渲染器的 store：`create(key)` 用控制器 adopt 的那一份。 */
  private readonly storeHandle = createSidebarRightStore(() => defaultSeed(this.kernel));

  /**
   * 交给渲染器的 store：`create(key)` 优先用控制器 adopt 的那一份。
   *
   * `clearPersisted` 必须补齐：上游 `StoreHandle` 的实例面带它（`stores.ts:521` 的 `create` 返回值里就有），
   * 而控制器 adopt 的那一份在我们这边只声明了「动作 + 快照 + 订阅」三面。缺它就等于把一个不完整的实例
   * 交给渲染器（以前靠 `as never` 盖住，真调到时是 `clearPersisted is not a function`）。
   */
  private readonly store = {
    ...this.storeHandle,
    create: (scopeKey?: string) => {
      if (scopeKey === undefined) return this.storeHandle.create();
      const adopted = this.surfaces.surfaceOf(scopeKey);
      if (adopted === undefined) return this.storeHandle.create(scopeKey);
      return {
        ...adopted,
        clearPersisted: () => {
          clearSidebarLayout(scopeKey);
        },
      };
    },
  };

  private readonly disposers: (() => void)[] = [];

  onInit(): void {
    // **装配期先核一次句柄**：store 的 seed 是 thunk，缺句柄要到「第一次开一格」才炸，而那时界面已经
    // 空着、栈也指不到装配清单。这里提前抛，排查点就落在装上。
    void this.kernel;
    const views = new SidebarSessionViews(this.sessions);
    this.views = views;
    const t = this.locale.bind(NS);
    const injected = this.injected();
    const tabTypes = {
      getSnapshot: () => this.tabs.entries(),
      subscribe: (listener: () => void) => this.tabs.subscribe(listener),
    };
    this.disposers.push(
      this.row.mounted.subscribe(() => {
        views.select(this.row.mounted.getSnapshot());
      }),
    );
    views.select(this.row.mounted.getSnapshot());
    this.disposers.push(
      this.slots.inject("rightbar", () => {
        const undo: (() => void)[] = [];
        undo.push(
          this.slots.register(
            {
              name: "rightbar",
              // 影子覆盖（越小越先）：同格还有上游 `ui-sidebar-right` 的 `RightbarRoot`，不带 priority 就是它赢。
              priority: -1,
              // 每个会话的右栏子树只渲 `rightbar.session` 那一段（子代理列表已归 `conversation.chat.aside`）。
              children: {
                "rightbar.session": { kind: "single", scope: "session" },
              },
              // 两处接线必须留着：`views.source`（视图清单）与 `mountView`（每会话 reference 的保留）。
              inject: () => ({
                hooks: { views: views.source },
                // 上游 `RightbarRoot` 的 `mountView(reference)` 收的就是渲染器给的 `SessionReference`。
                mountView: (reference: SessionReference) => views.mount(reference),
                // 上游 0.4 把「自动全屏」上报挪到根座位（`RightbarRootInjected`）：`RightbarContainer` 照同一
                // 规则算（`isAutoFullscreen(viewportWidth)`），经这里写回控制器。
                reportAutoFullscreen: (value: boolean) => {
                  this.surfaces.reportAutoFullscreen(value);
                },
              }),
            },
            RightbarContainer,
          ),
        );
        undo.push(
          this.slots.register(
            {
              name: "rightbar.session",
              // 影子覆盖（越小越先）：上游 `ui-sidebar-right` 那一格若在，本仓的注入面（`SidebarRightInjected`）要靠它赢。
              priority: -1,
              locale: NS,
              store: this.store,
              children: {
                "sidebar.right.pane.tab": {
                  kind: "keyed",
                  scope: "session",
                  inject: { hooks: { tabInfo: tabInfoFactory } },
                },
                "sidebar.right.pane.tab.title": {
                  kind: "keyed",
                  scope: "session",
                  inject: { hooks: { tabInfo: tabInfoFactory } },
                },
              },
              // 注入面按**上游那份类型**写（`SidebarRightInjected`）：参数与返回值全由上游的声明定，
              // 调用点不再用 `as never` 把它抹平——抹平之后「上游换了签名」就是静默失配。
              inject: (sessionId): SidebarRightInjected => ({
                ...injected,
                // 照上游 `index.ts:250-262`：`measureRoom` 是**按会话**的——规则记进该会话的 rooms 表。
                // 座位测完（`measureRoom(canSplitPane)`）后，控制器的 `canSplitPane` 就有了结论：
                // 窄栏时「分栏」不再静默生效。
                measureRoom: (canSplitPane) => {
                  // 上游判据的入参是品牌化的 `PaneId`，我们的契约只声明了 `string`（框架层不认识 dockkit 的 id）：
                  // 控制器拿到的 pane id 本来就来自布局，所以这里按上游那把 `brandString` 铸一次再交回去。
                  this.surfaces.measureRoom(sessionId, (paneId) => canSplitPane(paneIdOf(paneId)));
                },
                hooks: {
                  contextMenuTarget: this.contextMenus.active,
                  shortcuts: this.shortcuts.catalog,
                  tabTypes,
                  flash: this.row.flashOf(sessionId),
                },
                closeTab: (tabId) => {
                  this.row.close(tabId);
                },
                keyedHooks: {
                  // keyed 容器的键是**裸字符串**（tab 记录上的 id），tab 域要品牌化的 `TabId`：
                  // 铸造走上游那把 `brandString`（品牌只在编译期），调用点不再 `as never` 中转。
                  tabNavigation: (key) =>
                    this.row.tabDomain.occurrence(sessionId, { id: tabIdOf(key) }).navigation,
                },
                occurrence: (tab) => this.row.tabDomain.occurrence(sessionId, tab),
              }),
            },
            RightbarSeat,
          ),
        );
        undo.push(
          this.slots.inject("sidebar.right.pane.tab", () => {
            const guideUndo: (() => void)[] = [];
            guideUndo.push(
              this.slots.register(
                {
                  name: "sidebar.right.pane.tab",
                  key: GUIDE_ID,
                  locale: NS,
                  children: {
                    "sidebar.right.tab.guide.actions": { kind: "list", scope: "root" },
                    // guide 的子槽传的 `hookContext` 是 **`useTabInfo` 函数本身**（胶囊只要「点一下开那一页」），
                    // 所以这里要用上游的 `guideTabInfoFactory`（`(_standard, useTabInfo) => useTabInfo`）；
                    // 用通用的 `tabInfoFactory` 会把函数当 `TabHookContext` 对象读 → `useStore is not a function`。
                    "sidebar.right.tab.guide.entry": {
                      kind: "keyed",
                      scope: "session",
                      inject: { hooks: { tabInfo: guideTabInfoFactory } },
                    },
                    "sidebar.right.tab.guide": {
                      kind: "chain",
                      scope: "session",
                      inject: { hooks: { tabInfo: guideTabInfoFactory } },
                    },
                  },
                  inject: (): GuideInjected => ({
                    hooks: {
                      shortcuts: this.shortcuts.catalog,
                      guideEntries: {
                        getSnapshot: () => this.tabs.guide(),
                        subscribe: (listener: () => void) => this.tabs.subscribe(listener),
                      },
                      entryPins: this.pins.unpinned,
                      entryActions: {
                        getSnapshot: () =>
                          this.slots.entriesOfSlot("sidebar.right.tab.guide.actions").length > 0,
                        subscribe: (listener: () => void) =>
                          this.slots.subscribe("sidebar.right.tab.guide.actions", listener),
                      },
                    },
                    setPinned: this.pins.setPinned,
                  }),
                },
                GuideBody,
              ),
            );
            guideUndo.push(
              this.slots.register(
                { name: "sidebar.right.pane.tab.title", key: GUIDE_ID, locale: NS },
                GuideTitle,
              ),
            );
            return () => {
              for (const dispose of guideUndo.splice(0).toReversed()) dispose();
            };
          }),
        );
        undo.push(
          this.slots.inject("conversation.session.header.corner", () =>
            this.slots.register(
              {
                name: "conversation.session.header.corner",
                locale: NS,
                store: this.store,
                inject: () => ({ hooks: { shortcuts: this.shortcuts.catalog } }),
              },
              ExpandButton,
            ),
          ),
        );
        return () => {
          for (const dispose of undo.splice(0).toReversed()) dispose();
        };
      }),
    );
    // **HMR 容忍，不是允许重复注册**：dev 热更新会替换本模块，但旧实例的 `onDispose` 不会跑，
    // registry（由 `SidebarRightTabsDefault` 持有）里上一次的 guide 还在 → 再注册就抛
    // 「tab kind "guide" is already registered」。生产里 `onInit` 只跑一次，走不到这个分支。
    // 只跳过「同一个 guide id」，其它重复仍然会抛（不掩盖真 bug）。
    if (this.tabs.get(GUIDE_ID) === undefined) {
      this.disposers.push(this.tabs.register(guideDefinition(t)));
    }
  }

  /**
   * 座位注入面里与「页面周边」有关的那几个（不含按会话的 hooks / occurrence）。
   *
   * `measureRoom` **不在**这里：它是按会话的（规则记进该会话的 rooms 表），由 `inject(sessionId)` 那层覆盖。
   */
  private injected(): Pick<
    SidebarRightInjected,
    "syncPresentation" | "openTab" | "splitPane" | "toggleFullscreen"
  > {
    return {
      // 上游 0.4 起签名是 `syncPresentation(sessionId, presentation)`：只有当前在屏的会话的那次上报
      // 才写进布局层（座位离屏时，注册表已经呈现了下一个会话，迟到的那次上报要丢掉）。
      syncPresentation: (sessionId, { shown, track, fullscreen }) => {
        if (this.row.mounted.getSnapshot() !== sessionId) return;
        if (shown) this.layout.openRightbar(track, fullscreen);
        else this.layout.closeRightbar();
      },
      openTab: (kind, options) => {
        this.row.openTab(kind, options);
      },
      // 照上游 `index.ts:226-227` 的两行：`splitPane` 直接转；`toggleFullscreen` **先取 target 再传**
      // （它要判 `isTargetCurrent` / `host === 'float'` / `isExpanded`）。
      splitPane: (paneId) => {
        this.row.split(paneId);
      },
      toggleFullscreen: () => {
        const target = this.row.commandTarget();
        if (target !== undefined) this.row.toggleFullscreen(target);
      },
    };
  }

  onDispose(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
    this.views?.dispose();
    this.views = undefined;
  }
}
