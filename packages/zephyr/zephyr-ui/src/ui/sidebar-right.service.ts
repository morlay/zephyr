// 右栏的**抽象**（框架层）：动作面实现 + 每会话 surface，**不认识 sessions、不注册任何座位**。
//
// 内核用上游工厂造（`SidebarRightTabRegistry` + `createSidebarRightController` + 上游 store）；
// 座位（`rightbar` / `rightbar.session` / 角位按钮）归会话域——它们要绑 `sessions` 的 SessionReference。
//
// 命令要落到某个资源的 surface 上才有意义，所以「在屏资源」的 store 实例由这里懒建并交给控制器 `adopt`；
// 会话域通过契约的第二段（`SidebarRightSurfaces.surfaceOf`）拿到同一份实例。
//
// 「哪个槽位作用域决定在屏资源」是**行配置**（`configure(SidebarRightDefault, { onScreenScope })`）：
// 框架不认识具体域，装会话域的一方给 `session`。缺配置在构造期就抛——退化成「不绑在屏」的症状
// 是「右栏空着却不报错」，那正是排查了八轮的那个坑。
import type { SidebarRightController } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/service.ts";
import type { LayoutState } from "@deepseek-ai/dsh-client-ui-dockkit/client";
import {
  defaultSeed,
  GUIDE_KIND,
  pageAddress,
} from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/contract/seed.ts";
import {
  createSidebarRightStore,
  soleDockedTab,
} from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/stores.ts";
import type { PinResource } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/tab-domain.ts";
import type { SidebarSessionViews } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/session-views.ts";
import {
  createSidebarRightController,
  type SidebarRightPlacement,
  type SidebarRightHost,
  type SidebarRightSurfaceStore,
} from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/service.ts";
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import { SlotScopes } from "@morlay/zephyr-ui/contract";
import type { MenuContribution } from "@deepseek-ai/dsh-client-ui-context-menu/client";
import { ContextMenusClient } from "@morlay/zephyr-ui/contract";
import { LocaleDictionary, LocaleNamespace, LocaleRegistrar } from "@morlay/zephyr-ui/contract";
import { ResourcePinner } from "@morlay/zephyr-ui/contract";
// 投影那一半取生成物（`SidebarRightClient`）；本层扩展面的契约在 `_internal/sidebar-right-surfaces.ts`，
// 由本文件末尾的 `SidebarRightSurfacesDefault` 桥接同一份控制器实例（红线④方向②）。
import {
  SidebarRightClient as SidebarRight,
  SidebarRightSurfaces,
} from "@morlay/zephyr-ui/contract";
import { Router, type RouterQueryZone } from "@morlay/zephyr-ui/contract";
import { SidebarRightTabsHandle } from "@morlay/zephyr-ui/contract";

/**
 * surface 的 owner 键（**转发上游 `SessionKey` 语义**）。
 *
 * 名字里的「Session」属于上游控制器的面（`adopt` / `show` / `forget` / `tabsIn` 全收它），
 * 框架只是照抄这个键的类型；本层不解释它是哪种资源。
 */
export type SessionKey = Parameters<SidebarRightController["tabsIn"]>[0];

/**
 * 我们的 owner 键（**字符串**）是不是能当上游 `SessionKey` 用。
 *
 * 上游那个 brand 只是**类型层**防混用标记（`dsh-session/src/types.ts:21` 的 `Branded<'SessionId'>`：
 * `string` + 一个 unique symbol），运行期就是同一个字符串——没有可以校验的品牌位。上游自己在同一个边界上
 * 也是 `scopeKey as SessionId`（`sidebar-right/src/client/index.ts:213`）。所以本文件把「读作 owner 键、
 * 写作上游 id」这一层收在**这几个判据**里，判据本身是能查的：非空字符串。
 * @param value - owner 键（上游给的是 `string | undefined`）。
 * @returns 能不能当上游 id 用。
 */
function isSessionKey(value: unknown): value is SessionKey {
  return typeof value === "string" && value !== "";
}

/** 一个 tab 的 id（同上）。 */
type TabKey = Parameters<SidebarRightController["close"]>[0];

/** 右栏旁路在 query 里的命名空间（`right.*`）。 */
const RIGHT_QUERY_NAMESPACE = "right";

/** 右栏进地址的四项（展开、呈现、打开的 tab、激活 tab）。 */
const RIGHT_QUERY_KEYS = ["expanded", "mode", "tabs", "active"] as const;

/**
 * 一个会话布局里激活的那个 tab（active pane 的 `activeTabId`）。
 * @param layout - dockkit 的布局状态。
 * @returns 激活的 tab id，或 `undefined`。
 */
function activeTabOf(layout: LayoutState): string | undefined {
  const node = layout.nodes[layout.activePaneId];
  return node?.kind === "pane" ? node.activeTabId : undefined;
}

/**
 * 一个 tab 在 URL 里的身份：**内容身份**（`contentId`，如 `sidebar://guide` / `session://<id>`），
 * 不是 minted 的 `tab<N>`——`tab<N>` 是每次装配重新铸的序号，刷新与分享都认不回那一格。
 *
 * **写裸值**：`query.write` 里的 `URLSearchParams` 会编码一次，这里再 `encodeURIComponent` 就是双重编码
 * （地址里变成 `sidebar%253A%252F%252Fguide`，读回来对不上）；读也裸读（`get` 已经解过一次）。
 */

/**
 * `right.tabs` 的名单是否写坏了（孤立的 `%`，不是 `%XX` 那种合法百分号编码）：
 * 地址被手改 / 来自旧链接时整条键当没有——不猜、不关已开的 tab、不抛。
 * @param value - 地址里读到的 `right.tabs`。
 * @returns 写法合法为 true。
 */
function validContentList(value: string): boolean {
  return !/%($|[^0-9A-Fa-f])|%[0-9A-Fa-f]($|[^0-9A-Fa-f])/u.test(value);
}

/**
 * 一个会话布局里激活的那一格的内容身份（进 `right.active`）。
 * @param layout - dockkit 的布局状态。
 * @returns 编码后的内容身份，或 `undefined`。
 */
function activeContentOf(layout: LayoutState): string | undefined {
  const tabId = activeTabOf(layout);
  const tab =
    tabId === undefined
      ? undefined
      : Object.values(layout.tabs).find((candidate) => candidate.id === tabId);
  return tab?.contentId;
}

/** 右栏自己的文案（容器与 guide 读；上游组件的文案在 `sidebarRight` 命名空间）。 */
const DICTS = {
  zh: {
    panel: "右侧面板",
    close: "关闭标签",
    empty: "没有打开的标签",
    unavailable: "这个标签的正文还没有注册",
    expand: "展开右侧面板",
    closeOthers: "关闭其它标签",
    closeRight: "关闭右侧标签",
    "guide.title": "右侧面板",
    "guide.empty": "还没有可用的标签：从左栏打开文件、终端或浏览器",
  },
  en: {
    panel: "Right panel",
    close: "Close tab",
    empty: "No open tabs",
    unavailable: "No body is registered for this tab",
    expand: "Expand right panel",
    closeOthers: "Close other tabs",
    closeRight: "Close tabs to the right",
    "guide.title": "Right panel",
    "guide.empty": "No tabs yet — open a file, terminal, or browser from the left column",
  },
};

/** `rightbar` 命名空间的字典类（行私有字典：数据在装饰器上，装配按令牌给 `t`）。 */
@LocaleNamespace({ ns: "rightbar", locales: DICTS })
export class RightbarDictionary extends LocaleDictionary {}

/** 右栏的行配置（装配面用 `configure(SidebarRightDefault, { onScreenScope })` 给）。 */
export interface SidebarRightConfig {
  /** 决定「哪个资源在屏」的槽位作用域名（装会话域的一方给 `session`）。 */
  readonly onScreenScope?: string;
}

/** `ctx.sidebarRight` 的实现：上游控制器的转发面 + 每资源 surface。 */
@Injectable()
export class SidebarRightDefault extends SidebarRight implements OnInit, OnDispose {
  /**
   * 行配置的归一化：`configure(...)` 的 patch 要靠它落地（没有 `static Config` 时 feature 不生效）。
   *
   * **fail loud**：`onScreenScope` 是必填语义——缺它就只能「不绑在屏」，而那种降级在界面上的
   * 症状是「右栏空着、控制台干净」，所以这里直接抛，不带默认值。
   * @param input - 装配面给的补丁。
   * @returns 归一化后的配置。
   * @throws 没给 `onScreenScope`。
   */
  static Config(input?: SidebarRightConfig): { readonly onScreenScope: string } {
    const scope = input?.onScreenScope;
    if (scope === undefined || scope === "")
      throw new Error(
        "sidebarRight 缺 onScreenScope：装配面要写 configure(SidebarRightDefault, { onScreenScope })" +
          "（它决定哪个槽位作用域报「在屏」；不给就没有在屏资源，右栏会空着且不报错）",
      );
    return { onScreenScope: scope };
  }

  /**
   * @param rowConfig - 行配置（`static Config` 归一化后传进来）。
   */
  constructor(rowConfig?: SidebarRightConfig) {
    super();
    this.onScreenScope = SidebarRightDefault.Config(rowConfig).onScreenScope;
  }

  /** 决定「哪个资源在屏」的槽位作用域名（行配置给）。 */
  private readonly onScreenScope: string;
  /**
   * 内核句柄：控制器的第一个参数就是这份上游注册表实例（`createSidebarRightController(tabs, …)`）。
   *
   * **读句柄不读契约**：`SidebarRightTabs` 与上游 `sidebarRightTabs` 同名，dsh 形态下 `inject` 拿到的是
   * 上游实例，契约上多出来的 `face` 在那里是 `undefined`（红线④）。句柄是我们自己的契约（派生名
   * `zephyr-sidebar-right-tabs-handle`），只在这一形态的更上层装配提供——本行就是那一侧，所以必需注入。
   */
  private readonly tabs = inject(SidebarRightTabsHandle);

  /** 资源保留：一个 tab 在其 occurrence 存活期间钉住它打开的资源（可选：没装那一行时不钉）。 */
  private readonly resources = inject.optional(ResourcePinner);

  /** 本行私有字典的注册面（`rightbar` 命名空间）。 */
  private readonly locales = inject(LocaleRegistrar);

  /** 本行私有字典的令牌（`.t` 是翻译函数）。 */
  private readonly dictionary = inject(RightbarDictionary);

  /**
   * 我们这层的 scope 适配台账（**可选**：dsh 形态下不存在）。
   *
   * 「哪个会话在屏」靠它读 session adapter；拿不到时 `mounted` 恒空（不崩）——那种形态下这一面由
   * 上游 `ui-session` 自己管，不需要我们报。
   */
  private readonly scopes = inject.optional(SlotScopes);

  /** session 作用域源的订阅（`mounted` 的唯一来源）。 */
  private adapterSubscription: (() => void) | undefined;

  /** `scope('session')` 变化的订阅（adapter 晚到 / 替换）。 */
  private scopeSubscription: (() => void) | undefined;

  /** 右键菜单：右栏 tab 的关 / 关其它 / 关右侧（同层能力，框架链默认就有）。 */
  private readonly contextMenus = inject(ContextMenusClient);

  /** 控制器工厂：`onInit` 才能建（它要往上游注册表登记、并持有会话 map）。 */
  private factory: ReturnType<typeof createSidebarRightController> | undefined;

  /** 每个会话的 store 句柄（上游那份：布局、历史、动作都在它上面）。 */
  private readonly store = createSidebarRightStore(() => defaultSeed(this.tabs.face));

  /** 已建出来的会话 surface（`adopt` 过的实例）。 */
  private readonly surfaces = new Map<string, SidebarRightSurfaceStore>();

  /** 每个会话的 adopt 撤销函数。 */
  private readonly releases = new Map<string, () => void>();

  /** 每个会话 store 的订阅（把布局投影到地址的 `right.*`）。 */
  private readonly projections = new Map<string, () => void>();

  /** 路由行（可选：不装路由行时不写地址，右栏行为不变）。 */
  private router: Router | undefined;

  /** 路由行变化的订阅（`bindRouter` 建、`unbindRouter` 撤）。 */
  private disposeRouter: (() => void) | undefined;

  /** 正在把 store 的布局写进地址（这期间不把地址回灌给 store）。 */
  private projecting = false;

  /** 正在把地址的 `right.*` 应用给 store（这期间不把 store 写回地址）。 */
  private applying = false;

  /** 地址里的 `right.*` 已经消费过（首次建出会话 store 时以 URL 为准；之后切会话只投影）。 */
  private urlApplied = false;

  /** 字典与菜单的撤销函数。 */
  private readonly disposers: (() => void)[] = [];

  /** 建控制器、注册字典与右键菜单（**不注册任何座位**：座位归会话域）。 */
  onInit(): void {
    this.factory = createSidebarRightController(
      this.tabs.face,
      this.pin,
      this.host,
      this.retainView,
    );
    // `mounted` 的唯一来源：session 作用域源的当前绑定（上游由座位/控制器自己驱动，我们由这里驱动）。
    this.bindOnScreen();
    // 本行私有字典（`rightbar`）：数据在 `RightbarDictionary` 的 `@LocaleNamespace` 上，这里只注册它；
    // 上游 `sidebarRight` 命名空间的字典由生成的 `SidebarRightDictionary` 进自动注册清单，不用再手写。
    this.disposers.push(this.locales.register(RightbarDictionary));
    this.registerContextMenu();
  }

  /**
   * 把「哪个会话在屏」报给控制器（`mounted` 从这里来）。
   *
   * 这是 `mounted` 的**唯一来源**：`3+4+2` 删掉旧视图源时它被一起删了，`ui-subagent` 的拖拽判空因此恒走空分支。
   * session 作用域源可能晚于本行就位，所以装配期先试一次、之后跟着它变化。
   */
  private bindOnScreen(): void {
    // 两个都要：订阅（adapter 晚到 / 切换时生效）+ 立刻同步一次（adapter 已在时不能漏）。
    // 只做一个的后果都踩过：只订阅 → 早装的 adapter 永不绑定；只同步 → 晚到的不生效。
    this.scopeSubscription = this.scopes?.onScopeChange(this.onScreenScope, () => {
      this.attachOnScreen();
    });
    this.attachOnScreen();
  }

  /** 拿当前在屏作用域的 adapter 并（重新）绑定它的 `current`，然后报一次在屏资源。 */
  private attachOnScreen(): void {
    // 类型已由 `Slots.scope()` 给出（不再需要 `as` 断言）：作用域名是 string。
    const adapter = this.scopes?.scopeOf(this.onScreenScope);
    if (adapter === undefined) return;
    this.adapterSubscription?.();
    this.adapterSubscription = adapter.current.subscribe(() => {
      this.showOnScreen();
    });
    this.showOnScreen();
  }

  /** 把 adapter 当前的 key 报给控制器（`mounted` 的唯一写入口）。 */
  private showOnScreen(): void {
    const adapter = this.scopes?.scopeOf(this.onScreenScope);
    const key = adapter?.current.getSnapshot().key;
    this.factory?.show(isSessionKey(key) ? key : undefined);
    if (isSessionKey(key)) {
      // 在屏会话出现（装配晚于路由行 / 切会话）：先把地址里点名的 `right.*` 应用给它（深链 / 刷新
      // 恢复 tab），再把自己的布局投影回去。
      this.applyUrlTo(key);
      this.project(key);
    }
  }

  /**
   * 接上路由行（状态层接线，URL 为真源的右栏那一半）：地址变化时把 `right.*` 应用给在屏会话。
   *
   * 由**路由行**在它自己的 `onInit` 里调（`RouterDefault` 可选注入本行）：这一行不注入 `Router`——
   * 那会让它依赖路由条目、把路由行排到页面座位之前（路由行的装配期校验就读不到 `main` 的条目）。
   * 不装路由行时没人调它，地址不被写（行为不变）。
   * @param router - 路由行的对外面。
   */
  bindRouter(router: Router): void {
    // 可重复接：换一份（路由行重装）就把旧的那份退订掉，再订阅新的。
    this.unbindRouter();
    this.router = router;
    this.disposeRouter = router.onChange(this.onUrlChange);
    this.onUrlChange();
  }

  /** 松开路由行（退订它的变化；卸载与换绑都走它）。 */
  unbindRouter(): void {
    this.disposeRouter?.();
    this.disposeRouter = undefined;
    this.router = undefined;
  }

  /** 在屏会话的 owner 键（`onScreenScope` 的 adapter 当前绑定）。 */
  private onScreenSessionId(): string | undefined {
    const key = this.scopes?.scopeOf(this.onScreenScope)?.current.getSnapshot().key;
    return isSessionKey(key) ? key : undefined;
  }

  /** 地址变了（或初始一次）：把 `right.*` 应用给在屏会话的 store（URL 优先）。 */
  private readonly onUrlChange = (): void => {
    const sessionId = this.onScreenSessionId();
    if (sessionId === undefined || this.projecting || this.applying) return;
    this.applyUrlTo(sessionId);
  };

  /**
   * 把地址里的 `right.*` 应用给一个会话的 store：展开了没有、呈现模式、URL 点名了哪些 tab
   * （持久化里有而 URL 里没有的关掉）、激活哪个 tab。URL 没带的项保持 store 的原值（持久化回填）。
   * @param sessionId - 会话 id。
   */
  private applyUrlTo(sessionId: string): void {
    const router = this.router;
    const instance = this.surfaces.get(sessionId);
    if (router === undefined || instance === undefined || this.applying) return;
    if (!isSessionKey(sessionId)) return;
    const zone = router.query(RIGHT_QUERY_NAMESPACE);
    this.applying = true;
    try {
      const expanded = zone.read("expanded");
      if (expanded !== undefined) instance.actions.setExpanded(sessionId, expanded === "1");
      const mode = zone.read("mode");
      if (mode === "push" || mode === "fullscreen") instance.actions.setMode(sessionId, mode);
      // `right.tabs` / `right.active` 记的是**内容身份**（`contentId`，编码过），不是 minted 的 tab 序号。
      const tabs = zone.read("tabs");
      if (tabs !== undefined) {
        // 地址可能被手改 / 来自旧链接：百分号写法不合法就整条键当没有（不猜、也不关任何 tab）。
        const wanted = tabs === "" ? [] : validContentList(tabs) ? tabs.split(",") : undefined;
        if (wanted === undefined) return;
        // 地址点名了起始页（guide）就留着它；没点名时，自动播种的起始页给第一个恢复出来的 tab 让位
        // （与对外打开同一条规则，见 `guideToYield`）。
        const keepGuide = wanted.includes(pageAddress(GUIDE_KIND));
        // URL 点名而 store 里没有的（刷新 / 深链时 store 是新布局，只有默认页）：按 tab 注册表认领
        // （`candidates` 匹配 → `claim` 得 kind / title）后走 `openContent` 打开（与点击打开同一条路）；
        // 不认识的 contentId 忽略（不开、不报错）。
        for (const contentId of wanted) {
          if (this.openTabsOf(sessionId).some((tab) => tab.contentId === contentId)) continue;
          const [chosen] = this.tabs.face.candidates(contentId);
          if (chosen === undefined) continue;
          const claim = this.tabs.face.claim(contentId, chosen.kind);
          const replace = keepGuide ? undefined : this.seededGuideOf(sessionId);
          // `settled` 里不 `focusTab`：那一刻 tab 还没落进 pane（dockkit 会报「tab has no pane」）；
          // 激活交给下面的 `right.active` 那一支（那时 tab 已在布局里）。
          instance.actions.openContent(
            sessionId,
            {
              kind: claim.kind,
              contentId: claim.contentId,
              title: claim.title,
              ...(replace === undefined ? {} : { replaceTab: replace }),
            },
            () => {},
          );
        }
        for (const tab of this.openTabsOf(sessionId)) {
          if (!wanted.includes(tab.contentId)) instance.actions.closeTab(sessionId, tab.id);
        }
      }
      const active = zone.read("active");
      if (active !== undefined) {
        const found = this.openTabsOf(sessionId).find((tab) => tab.contentId === active);
        if (found !== undefined) instance.actions.focusTab(sessionId, found.id);
      }
    } finally {
      this.applying = false;
    }
  }

  /**
   * 把 store 的布局投影到地址的 `right.*`（`replaceState`，不新增后退项）。
   *
   * 关掉最后一个 tab 时把该会话的 `right.*` 键清掉；切主路由时它们自然保留（`push` 保留 query）。
   * @param sessionId - 会话 id。
   */
  private project(sessionId: string): void {
    const router = this.router;
    if (router === undefined || this.applying || this.projecting || !isSessionKey(sessionId))
      return;
    const instance = this.surfaces.get(sessionId);
    // 这个会话还没建出 store（渲染期懒建）：不知道它的布局，地址不动（别把 URL 清空）。
    if (instance === undefined) return;
    const layout = instance.getSnapshot().bySession[sessionId]?.layout;
    const zone: RouterQueryZone = router.query(RIGHT_QUERY_NAMESPACE);
    const tabs = this.openTabsOf(sessionId);
    this.projecting = true;
    try {
      // 这个会话还没有布局（没打开过右栏），或一个 tab 都没有：`right.*` 清掉。
      if (layout === undefined || tabs.length === 0) {
        for (const key of RIGHT_QUERY_KEYS) zone.write(key, undefined);
        return;
      }
      zone.write("expanded", layout.expanded ? "1" : "0");
      zone.write("mode", layout.mode);
      zone.write("tabs", tabs.map((tab) => tab.contentId).join(","));
      zone.write("active", activeContentOf(layout));
    } finally {
      this.projecting = false;
    }
  }

  /**
   * 这个会话里**自动播种的起始页**（guide）：它是 docked 面唯一的 tab 时返回它的 id，否则 `undefined`。
   *
   * 起始页不是用户点名要的内容，是列首次展开且空时 settle 播下的默认页（上游 `planSettle`）。
   * 别的 tab 到来时它让位（被新内容按 `replaceTab` 换掉），所以「别的 tabs 在时起始页不显示」；
   * 用户手动点 `+` 打开的 guide 走 {@link guideToYield} 的起始页豁免，与新内容并存。
   * @param sessionId - 会话 id。
   * @returns 该让位的 guide tab id（不是「唯一 docked tab」的 guide 不参与，`undefined`）。
   */
  private seededGuideOf(sessionId: string): TabKey | undefined {
    const layout = this.surfaces.get(sessionId)?.getSnapshot().bySession[sessionId]?.layout;
    if (layout === undefined) return undefined;
    const guide = Object.values(layout.tabs).find(
      (tab) => tab.kind === GUIDE_KIND && tab.contentId === pageAddress(GUIDE_KIND),
    );
    return guide !== undefined && soleDockedTab(layout, guide.id) ? guide.id : undefined;
  }

  /**
   * 起始页让位判据：这一次对外打开要不要把自动播种的起始页换掉（新内容占它的格，起始页在同一 entry 关掉）。
   *
   * 不插手的情形：打开的就是起始页本身（`+` 手动打开 guide）；调用方已点名放置方式
   * （`replaceTab` / `paneId` / `destination`）或要新分栏（`preferNewPane`）——那些是上游 tab 动作
   * 与深链的显式意愿。
   * @param isGuide - 这次打开的是不是起始页本身。
   * @param placement - 调用方给的放置选项（有没有都行）。
   * @returns 该让位的 guide tab id，或 `undefined`（不换）。
   */
  private guideToYield(
    isGuide: boolean,
    placement: (SidebarRightPlacement & { readonly destination?: unknown }) | undefined,
  ): TabKey | undefined {
    if (isGuide) return undefined;
    if (
      placement?.replaceTab !== undefined ||
      placement?.paneId !== undefined ||
      placement?.destination !== undefined ||
      placement?.preferNewPane === true
    )
      return undefined;
    const sessionId = this.core.mounted.getSnapshot();
    if (sessionId === undefined) return undefined;
    return this.seededGuideOf(sessionId);
  }

  /**
   * 一个会话当前打开的 tab（dock 顺序）。
   * @param sessionId - 会话 id（已收窄成上游 `SessionKey`）。
   * @returns tab 记录。
   */
  private openTabsOf(sessionId: SessionKey): ReturnType<SidebarRightController["tabsIn"]> {
    return this.core.tabsIn(sessionId);
  }

  /** 上游控制器（`onInit` 之前读到就是装配顺序错误）。 */
  private get core(): SidebarRightController {
    if (this.factory === undefined)
      throw new Error("sidebarRight 未初始化：装配顺序错误（onInit 之前被调用）");
    return this.factory.controller;
  }

  /** 文案函数（`rightbar` 命名空间）。 */
  private t(key: string): string {
    return this.dictionary.t(key);
  }

  /** 资源保留的实现：交给本仓的 `resources` 面。 */
  private readonly pin: PinResource = (address, signal) => {
    this.resources?.pin(address, signal);
  };

  /**
   * 每会话视图的持有（上游 `SidebarSessionViews['retain']`，工厂的第四个参数）。
   *
   * 上游那一份是 React 视图管理器（`../session-views.ts`）：持有 = 让该会话的右栏视图在后台渲染着，
   * 直到释放或请求的 body 挂载。本仓的「视图」就是那份每会话 store（座位渲染时经 {@link surfaceOf}
   * 懒建并交给控制器 `adopt`），所以持有 = 先把 store 建出来（`adopt` 因此立刻登记该会话）。
   * 本仓不回收单会话的 surface（只在整行卸载时全清，见 {@link onDispose}），所以释放没有要撤销的东西。
   * @param sessionId - 要持有的会话。
   * @returns 释放持有。
   */
  private readonly retainView: SidebarSessionViews["retain"] = (sessionId) => {
    this.surfaceOf(sessionId);
    return () => {};
  };

  /** 座位上报的「视口窄到会自动全屏」（`reportAutoFullscreen` 写，`host.autoFullscreen()` 读）。 */
  private autoFullscreen = false;

  /**
   * 页面周边交给控制器的三件事：自动全屏按座位上报、聚焦保持交给浏览器默认。
   *
   * 上游用 `openWithPaneFocus` / `closeWithPaneFocus` 做 DOM 焦点连续性；我们这套座位不拆 pane，
   * 换页本来就把焦点交给新内容，所以直接执行操作。
   */
  private readonly host: SidebarRightHost = {
    // 控制器真的读它（上游 `service.ts:777` 的 `this.host.autoFullscreen()`）：写死 `false` 时
    // 「窄视口自动全屏」这条判定永远不成立。值由座位经 `reportAutoFullscreen` 上报。
    autoFullscreen: () => this.autoFullscreen,
    openWithFocus: (_sessionId, open) => {
      open();
    },
    closeWithFocus: (_sessionId, _paneId, close) => {
      close();
    },
  };

  /**
   * 某个资源的 surface：第一次要就建出来、交给控制器 adopt（命令才有落点）。
   *
   * 参数名沿用上游 `SessionKey` 的语义（见 {@link SessionKey}）：框架只把它当 owner 键透传。
   * @param sessionId - owner 键。
   * @returns 该资源的 store 实例（同一 owner 永远是同一个）。
   */
  surfaceOf(sessionId: string): SidebarRightSurfaceStore | undefined {
    const existing = this.surfaces.get(sessionId);
    if (existing !== undefined) return existing;
    const instance = this.store.create(sessionId) as SidebarRightSurfaceStore;
    this.attach(sessionId, instance);
    return instance;
  }

  /**
   * 记下一个会话的 surface 并交给控制器 adopt（幂等）。
   * @param sessionId - 会话 id。
   * @param instance - 该会话的 store 实例。
   */
  private attach(sessionId: string, instance: SidebarRightSurfaceStore): void {
    if (this.surfaces.has(sessionId)) return;
    this.surfaces.set(sessionId, instance);
    // URL 优先：**先**按地址里的 `right.*` 定这个会话的布局，再 adopt / 订阅——上游 `adopt` 会立刻
    // 动一次 store，那时若已订阅就会把持久化的布局投影回地址、盖掉 URL。
    if (!this.urlApplied) {
      this.urlApplied = true;
      this.applyUrlTo(sessionId);
    }
    this.releases.set(sessionId, this.adopt(sessionId, instance));
    this.projections.set(
      sessionId,
      instance.subscribe(() => {
        this.project(sessionId);
      }),
    );
    this.project(sessionId);
  }

  /**
   * 把一个会话的 store 交给控制器（之后它的命令都落在这份 surface 上）。
   *
   * **只做上游那两件事**（`service.ts:115-129` 的 `adopt`：登记 + 订阅同步），**不报在屏**。
   * 报在屏的唯一入口是 {@link attachOnScreen}（走 `SlotScopes` 的 adapter `current`）。
   *
   * 为什么这条要钉住：`surfaceOf` 由渲染器在**渲染期**调（上游 `index.ts:207` 的
   * `store.create(scopeKey)` ← `scoped-slots.tsx` 的 `host.storeOf`）。在这里顺手 `show` 一次，
   * 等于在渲染期同步写 `mounted` 的源 → `RightbarRoot` 的 uSES 订阅者被通知，React 报
   * `Cannot update a component (RightbarRoot) while rendering a different component (SessionEntry)`。
   * @param sessionId - 会话 id。
   * @param instance - 该会话的 store 实例。
   * @returns 撤销函数。
   */
  private adopt(sessionId: string, instance: SidebarRightSurfaceStore): () => void {
    if (!isSessionKey(sessionId)) return () => {};
    return this.factory?.adopt(sessionId, instance) ?? (() => {});
  }

  /** 注册右栏 tab 的右键菜单：关 / 关其它 / 关右侧（「右侧」按记录顺序算）。 */
  private registerContextMenu(): void {
    this.registerTabMenu({
      id: "sidebar.close",
      target: "tab",
      order: 100,
      resolve: ({ sessionId, paneId, tab }) => {
        const scope = this.core.menuTabs(sessionId, paneId, tab.id);
        if (!scope.close && scope.all.length === 0) return [];
        const closeMany = (ids: readonly TabKey[]): void => {
          for (const id of ids) {
            if (this.core.menuTabs(sessionId, paneId, tab.id).all.includes(id))
              this.core.closeIn(sessionId, id);
          }
        };
        return [
          {
            id: "close",
            label: this.t("close"),
            disabled: !scope.close,
            run: () => {
              if (this.core.menuTabs(sessionId, paneId, tab.id).close)
                this.core.closeIn(sessionId, tab.id);
            },
          },
          {
            id: "others",
            label: this.t("closeOthers"),
            disabled: scope.all.length === 0,
            run: () => {
              closeMany(scope.all);
            },
          },
          ...(scope.right.length === 0
            ? []
            : [
                {
                  id: "right",
                  label: this.t("closeRight"),
                  run: () => {
                    closeMany(scope.right);
                  },
                },
              ]),
        ];
      },
    });
  }

  /**
   * 注册一条 `'tab'` 档的右键菜单贡献。
   *
   * 上游 `register<K extends keyof ContextMenuTargetMap>` 是泛型方法；生成契约用 `Parameters<>` 投影，
   * `K` 被拍平成全集联合，于是 `resolve` 的形参变成所有目标类型的联合（读不到 `sessionId` / `tab`）。
   * 这里按 `'tab'` 那一档声明一次：`MenuContribution` 的成员都是方法（参数逆变），窄档放进宽档位置合法。
   * @param contribution - `'tab'` 档的菜单贡献。
   */
  private registerTabMenu(contribution: MenuContribution<"tab">): void {
    this.disposers.push(this.contextMenus.register(contribution));
  }

  /** 控制器（测试与装配排查用）。 */
  get controller(): SidebarRightController {
    return this.core;
  }

  get mounted(): SidebarRight["mounted"] {
    return this.core.mounted;
  }

  readonly openResource: SidebarRight["openResource"] = (address, options) => {
    // 起始页让位：打开文件 / 资源时把自动播种的起始页换掉（`right.expanded` 之外的 tab 层规则，见 `guideToYield`）。
    const replace = this.guideToYield(address === pageAddress(GUIDE_KIND), options);
    this.core.openResource(
      address,
      replace === undefined ? options : { ...options, replaceTab: replace },
    );
  };

  readonly openContent: SidebarRight["openContent"] = (kind, content, options) => {
    this.core.openContent(kind, content, options);
  };

  readonly openTab: SidebarRight["openTab"] = (kind, options) => {
    // `+`（`openTab(GUIDE_KIND)`）打开起始页自己：豁免让位，其余 kind 照同一条规则让位。
    const replace = this.guideToYield(kind === GUIDE_KIND, options);
    this.core.openTab(kind, replace === undefined ? options : { ...options, replaceTab: replace });
  };

  readonly close: SidebarRight["close"] = (tabId) => {
    this.core.close(tabId);
  };

  readonly hide: SidebarRight["hide"] = (tabId) => {
    this.core.hide(tabId);
  };

  readonly active: SidebarRight["active"] = () => this.core.active();

  readonly isExpanded: SidebarRight["isExpanded"] = () => this.core.isExpanded();

  readonly toggleExpanded: SidebarRight["toggleExpanded"] = () => {
    this.core.toggleExpanded();
  };

  /** 全屏呈现（上游 0.3.0 新增的三面）：窄视口下也算在屏全屏，见上游 `ISidebarRight.isFullscreen`。 */
  readonly isFullscreen: SidebarRight["isFullscreen"] = () => this.core.isFullscreen();

  readonly enterFullscreen: SidebarRight["enterFullscreen"] = () => {
    this.core.enterFullscreen();
  };

  readonly exitFullscreen: SidebarRight["exitFullscreen"] = () => {
    this.core.exitFullscreen();
  };

  readonly focus: SidebarRight["focus"] = (tabId) => {
    this.core.focus(tabId);
  };

  get tabDomain(): SidebarRightController["tabDomain"] {
    return this.core.tabDomain;
  }

  get openTabs(): SidebarRightController["openTabs"] {
    return this.core.openTabs;
  }

  readonly tabsIn: SidebarRight["tabsIn"] = (sessionId) => this.core.tabsIn(sessionId);

  readonly closeIn: SidebarRight["closeIn"] = (sessionId, tabId) =>
    this.core.closeIn(sessionId, tabId);

  readonly openTabIn: SidebarRight["openTabIn"] = (sessionId, kind, options) =>
    this.core.openTabIn(sessionId, kind, options);

  readonly openResourceIn: SidebarRight["openResourceIn"] = (sessionId, address, options) =>
    this.core.openResourceIn(sessionId, address, options);

  /**
   * 后台持有某个会话的右栏（上游 0.4.0-rc.1 的 `SidebarRightController.retain`，桌面 Browser 命令路径用）：
   * 保持该会话的视图，并等到它的 store 接受 tab 操作；`signal` 中止则放掉持有并抛。
   */
  readonly retain: SidebarRight["retain"] = (sessionId, signal) =>
    this.core.retain(sessionId, signal);

  /** 在某个会话的 pane 里选一个 tab：不展开栏、不动键盘焦点、不记布局历史。 */
  readonly selectIn: SidebarRight["selectIn"] = (sessionId, tabId) =>
    this.core.selectIn(sessionId, tabId);

  /**
   * 把某个会话的 tab 显示成它停靠栏的活动页（浮窗里的按浮窗自己的停靠动作收回），
   * 并在同一条布局记录里展开 / 收起那一栏（不动键盘焦点）。
   */
  readonly dockIn: SidebarRight["dockIn"] = (sessionId, tabId, expanded) =>
    this.core.dockIn(sessionId, tabId, expanded);

  /** 某个会话的 tab 现在显示着没有（只看该会话的布局；后台保留下来的会话同样算）。 */
  readonly isShowingIn: SidebarRight["isShowingIn"] = (sessionId, tabId) =>
    this.core.isShowingIn(sessionId, tabId);

  readonly commandTarget: SidebarRight["commandTarget"] = (element) =>
    this.core.commandTarget(element);

  readonly openTabFromTarget: SidebarRight["openTabFromTarget"] = (kind, target) =>
    this.core.openTabFromTarget(kind, target);

  /** 捕获持有当前 DOM 焦点的页面（焦点在右栏外时返回 `undefined`）。 */
  readonly focusedTarget: SidebarRight["focusedTarget"] = (element) =>
    this.core.focusedTarget(element);

  /** 判捕获目标现在还能不能关。 */
  readonly canCloseTarget: SidebarRight["canCloseTarget"] = (target) =>
    this.core.canCloseTarget(target);

  /** 关一个捕获的页面（走资源清理钩子）。 */
  readonly closeTarget: SidebarRight["closeTarget"] = (target) => this.core.closeTarget(target);

  /** 判捕获目标是否仍然成立（身份 + 导航 revision）。 */
  readonly isTargetCurrent: SidebarRight["isTargetCurrent"] = (target) =>
    this.core.isTargetCurrent(target);

  /** 说明「分栏」为什么不可用（`undefined` 表示可分）。 */
  readonly splitBlock: SidebarRight["splitBlock"] = (target) => this.core.splitBlock(target);

  readonly registerCloseHandler: SidebarRight["registerCloseHandler"] = (kind, handler) =>
    this.core.registerCloseHandler(kind, handler);

  readonly menuTabs: SidebarRight["menuTabs"] = (sessionId, paneId, tabId) =>
    this.core.menuTabs(sessionId, paneId, tabId);

  /**
   * 全屏切换：**必须转发**，不能是 no-op。
   *
   * 上游 `RightbarSeat` 头部的「全屏」按钮走注入面 `toggleFullscreen`，注入实现是
   * 「`commandTarget()` 取目标 → `toggleFullscreen(target)`」(`ui-sidebar-right/src/client/index.ts:227`)。
   * 座位侧照那个形状调这里；这里只做转发。
   */
  readonly toggleFullscreen: SidebarRight["toggleFullscreen"] = (target) =>
    this.core.toggleFullscreen(target);

  /** 分栏（注入面 `splitPane` 走它）。 */
  readonly split: SidebarRight["split"] = (paneId) => this.core.split(paneId);

  /** 浮窗（`float`）：把停靠的 pane 浮起来。 */
  readonly float: SidebarRight["float"] = (tabId, rect) => this.core.float(tabId, rect);

  /** 停回分栏（`dock`）。 */
  readonly dock: SidebarRight["dock"] = (paneId) => this.core.dock(paneId);

  /**
   * 记下某个会话「停靠区够不够分栏」：转发上游工厂的 `measure`（它写控制器的 rooms 表）。
   *
   * 消费方是座位注入面的 `measureRoom`；不转发时 `canSplitPane` 把「没测量过」当 `true`。
   * rooms 的清理随 `forget`（上游在撤销会话时 `rooms.delete`，我们的 `onDispose` 会调它）。
   * @param sessionId - 会话 id。
   * @param canSplitPane - 该会话的分栏判据。
   */
  measureRoom(sessionId: string, canSplitPane: (paneId: string) => boolean): void {
    if (!isSessionKey(sessionId)) return;
    this.factory?.measure(sessionId, canSplitPane);
  }

  /**
   * 上报「视口窄到会自动全屏」：写进 host 的读面（`host.autoFullscreen()` 返回它）。
   * @param value - 座位这一帧的结论。
   */
  reportAutoFullscreen(value: boolean): void {
    this.autoFullscreen = value;
  }

  readonly flashOf: SidebarRight["flashOf"] = (sessionId) => this.core.flashOf(sessionId);

  /**
   * 回退一个意图（上游 `_undo`）。
   *
   * `@internal` 不是 `private`：上游 `.d.ts` 里它就在公开面上，只是「没有面向用户的控件」。
   */
  readonly _undo: SidebarRight["_undo"] = () => this.core._undo();

  /** 前进一个意图（上游 `_redo`，同 {@link _undo}）。 */
  readonly _redo: SidebarRight["_redo"] = () => this.core._redo();

  /** 卸载：撤菜单与字典，撤销 adopt，让控制器忘掉会话。 */
  onDispose(): void {
    this.scopeSubscription?.();
    this.scopeSubscription = undefined;
    this.adapterSubscription?.();
    this.adapterSubscription = undefined;
    this.factory?.show(undefined);
    for (const dispose of this.disposers.splice(0)) dispose();
    for (const dispose of this.projections.values()) dispose();
    this.projections.clear();
    for (const release of this.releases.values()) release();
    this.releases.clear();
    for (const sessionId of this.surfaces.keys()) {
      if (isSessionKey(sessionId)) this.factory?.forget(sessionId);
    }
    this.surfaces.clear();
  }
}

/**
 * `SidebarRightSurfaces` 的实现（适配层）：把**同一份**控制器实例的本层扩展面交出去。
 *
 * 为什么不读投影契约：`SidebarRight` 是上游控制器面的投影，红线④不许它带这三个成员；实例只有实现类
 * 自己有，所以按**实现类**注入（同一令牌，类型不同；`SidebarRightTabsHandleDefault` 同一形态）。identity 因此
 * 天然一致——不是第二份控制器。
 */
@Injectable()
export class SidebarRightSurfacesDefault extends SidebarRightSurfaces {
  private readonly controller = inject(SidebarRightDefault);

  surfaceOf(sessionId: string): ReturnType<SidebarRightSurfaces["surfaceOf"]> {
    return this.controller.surfaceOf(sessionId);
  }

  measureRoom(sessionId: string, canSplitPane: (paneId: string) => boolean): void {
    this.controller.measureRoom(sessionId, canSplitPane);
  }

  reportAutoFullscreen(value: boolean): void {
    this.controller.reportAutoFullscreen(value);
  }
}
