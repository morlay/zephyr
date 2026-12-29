// 路由行的实现：装配期校验（路由表与页面座位）、按地址匹配并驱动 `main` 的选中项、`Router` 令牌的对外面。
//
// **地址是状态的真源**：用户动作导航只改地址（`push`，新增后退项）；上游自发的变化（点侧栏切面板）
// 与规范化（`/settings` 缺分节 → 注册表里第一个分节）走 `replace`（不新增后退项）。所有地址变化
// （push / replace / POP）只从 `history.listen` 一个入口进 `sync`：`action === "POP"` 是用户显式按
// 前进 / 后退（这一趟不做会话反向投影）。地址驱动是一条可注入的 `history` 实例（`RouterHistory`：
// 生产是 `createBrowserHistory()`，测试覆盖成 `createMemoryHistory(...)`）——这一行不碰 `window.history` /
// `window.location` / `popstate`。query 按旁路名分区（`right.*`），未知键原样保留，切主路由时自然保留。
//
// 地址的声明在座位类上（`@PageRoute(path, { slots })`，一份真源）：`SlotSeat.onInit` 装配期把它登记到
// `SlotRegistrar`，本行 `onInit` 从登记表建内存地址表并校验每条 `main` 键都有条目。所以
// `provideRouter()` 要排在**页面座位之后**（地址模式不由装配面写第二份）。
import type { MainPanelId } from "@deepseek-ai/dsh-client-ui-layout/client";
import { Action, type History, type Update } from "history";
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import {
  LayoutClient,
  PageRouteTableRef,
  Router,
  RouterHistory,
  SESSION_SCOPE_NAME,
  ScopeOpeners,
  SlotScopes,
  SlotRegistrar,
  SlotsClient as Slots,
  prefetchSeatLoader,
  slotKeyOf,
  slotMetaOf,
  type PageRouteSlotSpec,
  type PageRouteSpec,
  type RouterMatch,
  type RouterQueryZone,
} from "@morlay/zephyr-ui/contract";
import type { SlotsRuntimeFace } from "../slot-registration.ts";
import { SidebarRightDefault } from "../sidebar-right.service.ts";
import { SettingsPageSeat } from "../settings/page.tsx";
import { MainSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import {
  ROOT_PATH,
  isSlotSpec,
  matchRoute,
  parseRouteTable,
  routeParamNamesOf,
  type ParsedRoute,
} from "./table.ts";

/**
 * 一个字符串能不能当 `main` 的条目键用（品牌只是类型层防混用标记，运行期就是同一个字符串）。
 * @param value - 条目键。
 * @returns 非空为 true。
 */
function isMainPanelId(value: string): value is MainPanelId {
  return value !== "";
}

/**
 * 一条路由「期望的 `main` 选中项」：root（`/`）与标了 `activePanel: "none"` 的页面是 `null`（无全局面板），
 * 其余是它自己的 `main` 键。**只用于 `selectPanel` 与「是不是上游自发变化」的比较**，不影响 `match`。
 * @param route - 命中的那条路由。
 * @returns `main` 键，或 `null`。
 */
function activePanelKeyOf(route: PageRouteSpec): string | null {
  return route.path === ROOT_PATH || route.activePanel === "none" ? null : route.key;
}

/**
 * 一个作用域 binding 的会话键（空串与 `undefined` 都算没有当前会话）。
 * @param binding - `session` 作用域 `current` 的快照。
 * @returns 会话键，或 `undefined`。
 */
function sessionKeyOf(
  binding: { readonly key?: string | undefined } | undefined,
): string | undefined {
  const key = binding?.key;
  return key === undefined || key === "" ? undefined : key;
}

/**
 * `Router` 契约的实现：地址 <-> `main` 选中项。
 */
@Injectable()
export class RouterDefault extends Router implements OnInit, OnDispose {
  private readonly layout = inject(LayoutClient);

  private readonly slots: SlotsRuntimeFace = inject(Slots);

  /** 地址驱动（`history` 包的一条实例：浏览器 / 内存两种实现可换；默认浏览器）。 */
  private readonly driver = inject(RouterHistory);

  /** 只读表读口（`provideRouter()` 清单里给的那个盒子：本行装配期把建好的表填进去，座位据此反查地址）。 */
  private readonly tableRef = inject(PageRouteTableRef);

  private readonly registrar = inject(SlotRegistrar);

  /** 右栏（可选：装了它就把路由的对外面交给它做状态层接线——`right.*` 旁路）。 */
  private readonly sidebarRight = inject.optional(SidebarRightDefault);

  /** 设置页的座位（可选：装了它就把 `Router` 交给它——壳的分节导航与当前分节走契约面）。 */
  private readonly settingsPage = inject.optional(SettingsPageSeat);

  /** 按作用域名注册的 opener（`provideRouter()` 的清单提供；不装路由行时不在这里）。 */
  private readonly scopeOpeners = inject.optional(ScopeOpeners);

  /** 作用域台账（框架层自己的：读 `session` 作用域的当前资源键，不认识域）。 */
  private readonly scopes = inject.optional(SlotScopes);

  /** 解析过的路由（`onInit` 时按装配期口径解析一遍）。 */
  private routes: readonly ParsedRoute[] = [];

  private readonly listeners = new Set<() => void>();

  /** 「地址 → 上游」同步完成的订阅（域侧只读同步自己的 store 用）。 */
  private readonly syncListeners = new Set<(match: RouterMatch) => void>();

  private current: RouterMatch | undefined;

  /** 正在按地址驱动（这期间 `panelInfo` 的变化不算上游自发变化，不回写地址）。 */
  private syncing = false;

  /** 装配阶段（`onInit` 到它的微任务之间）：`@PageRoute` 的登记可能还没完，未匹配的地址先不回退。 */
  private assembling = false;

  /** 卸载后不再写地址、不再处理地址变化。 */
  private disposed = false;

  /** `history.listen` 的退订。 */
  private disposeHistory: (() => void) | undefined;

  /** 位置条目变化的重算订阅（`strict` 条目晚登记 / 撤销时再算一遍）。 */
  private disposeSlotEntries: readonly (() => void)[] = [];

  /** 上一次投射过的「作用域 + 参数值」（同一地址重算时不重复投射）。 */
  private openedScope: string | undefined;

  private disposePanelInfo: (() => void) | undefined;

  /** 页面路由登记变化的退订（座位晚登记 / 撤销时重建表）。 */
  private disposePageRoutes: (() => void) | undefined;

  /** 正在按前进 / 后退（`action === "POP"`）驱动：用户显式导航，会话反向投影**不改写**地址。 */
  private fromHistory = false;

  /** 这一趟 `sync` 是「当前会话变了」引起的（切会话 / `openSession`）。 */
  private sessionChanged = false;

  private disposeScopeChange: (() => void) | undefined;

  /** `session` 作用域 adapter 的 `current` 订阅（会话切换时同步地址）。 */
  private disposeSessionKey: (() => void) | undefined;

  /** 上一次看到的 `session` 作用域当前会话键（`undefined` = 还没有当前会话；用来区分首次 / 晚绑定与真切会话）。 */
  private lastSessionKey: string | undefined;

  /** 这条地址驱动（注入面 `RouterHistory` 给的 `history` 实例）。 */
  private get history(): History {
    return this.driver.history;
  }

  /**
   * 装上路由行：从 `@PageRoute` 的登记表建内存地址表（**地址的声明只有座位那一份真源**），校验每条
   * `main` 键都有条目，把表填进只读读口，订 `history.listen`（地址变化的唯一入口）、位置条目变化与
   * 上游的选中项变化，然后按当前地址驱动一次。
   *
   * ⚠️ **装配顺序**：带 `inject.optional(Router)` 的行不能排在 `@PageRoute` 页面座位之前——本行
   * `onInit` 从登记表建表；排在本行之后的页面座位（`Router` 的消费方会把本行提前实例化，于是 `provideRouter()`
   * 之前、消费方之后的那批页面座位）的 `@PageRoute` 登记**晚于本行 `onInit`**。装配期由 `provideRouter()`
   * 清单末尾的收尾行调 {@link settled} 兜住：那时表建全、`main` 条目也齐，才判「未匹配」；装配之后晚登记
   * 的页面路由由登记表的订阅兜住（重建表 + 再驱动一次）。`provideRouter()` 本身仍写在页面座位之后。
   * @throws 表里每条非 root 的 key 在 `main` 位置没有条目。
   */
  onInit(): void {
    this.routes = this.buildRoutes();
    this.validateAgainstMain();
    // 只读表读口：座位（侧栏设置入口、设置壳这类非本行的消费方）按它反查地址。
    this.tableRef.table = this.routes.map((route) => route.spec);
    // 所有地址变化（push / replace / POP）只从这一个入口进 `sync`。
    this.disposeHistory = this.history.listen(this.onHistoryChange);
    // 位置条目晚登记 / 变化时再算一次（`strict` 的条目可能晚于初始 `sync`）。
    this.watchSlotEntries();
    // 页面路由晚登记（排在本行之后 `onInit` 的页面座位）：重建表，装配之后的话再驱动一次。
    this.disposePageRoutes = this.registrar.onPageRoutesChanged(this.onPageRoutesChanged);
    // 当前会话晚到 / 变化时再判一次（`SlotScopes` 台账不认识域）：adapter 装 / 换时重订它的 `current`。
    this.disposeScopeChange = this.scopes?.onScopeChange(SESSION_SCOPE_NAME, () => {
      this.watchSession();
      this.sync();
    });
    this.watchSession();
    this.disposePanelInfo = this.layout.panelInfo.subscribe(this.onPanelInfo);
    // 右栏的 `right.*` 旁路接线：由路由行主动交给它（反过来注入会把这一行排到页面座位之前）。
    this.sidebarRight?.bindRouter(this);
    // 设置页的壳同样拿这一份 `Router`（同理：它注入 `Router` 会让它排到本行之后）。
    this.settingsPage?.bindRouter(this);
    // 装配期（收尾行 `settled()` 之前）表可能还没建全：这一趟先按现有表匹配，**未匹配的地址不立刻回退
    // 到 `/`**（那会把一条合法的深链抹掉）。收尾行在清单末尾——页面座位都登记完之后调 `settled()`：
    // 重建表、补订新路由 `slots` 关联的位置条目，再按完整的表驱动一次，那时仍未匹配才回退。
    this.assembling = true;
    this.sync();
  }

  /**
   * 装配收尾（`provideRouter()` 清单末尾的收尾行调）：清单里排在路由行之后的页面座位都已登记完，
   * 表建全了——按完整的表再驱动一次当前地址，这时仍未匹配才回退到 `/`。
   * @returns 无。
   */
  settled(): void {
    if (this.disposed) return;
    this.assembling = false;
    this.rebuildRoutes();
    this.validateAgainstMain();
    this.sync();
  }

  /**
   * 从 `@PageRoute` 的登记表建内存地址表：`main` 键 → 地址模式 → `slots` 关联。
   *
   * root（`/`）不由座位声明（上游那一格没有我们的座位类）：登记表里没有 `path: ""` 时补一条——它的
   * `key` 是空串占位（root 落到 `selectPanel(null)`，**不对应任何 `main` 条目**：路由行里没有上层键字面量）。
   * @returns 解析过的路由。
   */
  private buildRoutes(): readonly ParsedRoute[] {
    const table: PageRouteSpec[] = this.registrar.pageRoutesOf().map((registration) => ({
      path: registration.path,
      key: registration.key,
      ...(registration.slots === undefined ? {} : { slots: registration.slots }),
      ...(registration.scope === undefined ? {} : { scope: registration.scope }),
      ...(registration.strict === true ? { strict: true } : {}),
      ...(registration.activePanel === undefined ? {} : { activePanel: registration.activePanel }),
    }));
    if (!table.some((spec) => spec.path === ROOT_PATH)) table.unshift({ path: ROOT_PATH, key: "" });
    return parseRouteTable(table);
  }

  /** 重建地址表（登记变了 / 装配收尾）：表、只读读口与 `slots` 关联的位置条目订阅一起更新。 */
  private rebuildRoutes(): void {
    this.routes = this.buildRoutes();
    this.tableRef.table = this.routes.map((route) => route.spec);
    this.watchSlotEntries();
  }

  /** 卸载：撤掉地址与选中项的监听，清订阅，此后不再写地址。 */
  onDispose(): void {
    this.disposed = true;
    this.assembling = false;
    // 表读口清空：卸载后座位不该再看到这张表；设置页的壳也松开这一份 `Router`。
    this.tableRef.table = [];
    this.settingsPage?.unbindRouter();
    this.disposeHistory?.();
    this.disposeHistory = undefined;
    this.disposePageRoutes?.();
    this.disposePageRoutes = undefined;
    for (const dispose of this.disposeSlotEntries) dispose();
    this.disposeSlotEntries = [];
    this.disposeScopeChange?.();
    this.disposeScopeChange = undefined;
    this.disposeSessionKey?.();
    this.disposeSessionKey = undefined;
    this.disposePanelInfo?.();
    this.disposePanelInfo = undefined;
    this.listeners.clear();
    this.syncListeners.clear();
  }

  match(): RouterMatch | undefined {
    return this.current;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeApplied(listener: (match: RouterMatch) => void): () => void {
    this.syncListeners.add(listener);
    return () => {
      this.syncListeners.delete(listener);
    };
  }

  query(namespace: string): RouterQueryZone {
    const prefix = `${namespace}.`;
    return {
      read: (key) => this.searchParamsOf().get(`${prefix}${key}`) ?? undefined,
      write: (key, value) => {
        if (this.disposed) return;
        // 从现有 query 出发改一个键：别的命名空间与不认识的键原样留着。
        const params = this.searchParamsOf();
        if (value === undefined) params.delete(`${prefix}${key}`);
        else params.set(`${prefix}${key}`, value);
        const search = params.toString();
        const { pathname, hash } = this.history.location;
        // 地址写回走 `replace`（不新增后退项）；变化经 `history.listen` 进 `sync`。
        this.history.replace(`${pathname}${search === "" ? "" : `?${search}`}${hash}`);
        // `sync` 期间被挡回的那一次（外层 `sync` 不再重跑）：至少把通知补上。
        if (this.syncing) this.notify();
      },
      entries: () => {
        const zone: Record<string, string> = {};
        for (const [key, value] of this.searchParamsOf()) {
          if (key.startsWith(prefix)) zone[key.slice(prefix.length)] = value;
        }
        return zone;
      },
    };
  }

  /**
   * 当前地址的 query 参数（每次新读：地址是唯一真源，不缓存）。
   * @returns query 表。
   */
  private searchParamsOf(): URLSearchParams {
    return new URLSearchParams(this.history.location.search);
  }

  push(path: string): void {
    if (this.disposed) return;
    // 地址变化只从 `history.listen` 一个入口进 `sync`（这里只写地址）。
    this.history.push(this.addressWith(path));
  }

  replace(path: string): void {
    if (this.disposed) return;
    this.history.replace(this.addressWith(path));
  }

  /**
   * 把一条地址补成「带当前 query 与 hash」的完整地址（切主路由时旁路自然保留）。
   * @param path - 路径（自己带 `?` 时原样用）。
   * @returns 完整地址。
   */
  private addressWith(path: string): string {
    if (path.includes("?")) return path;
    const { search, hash } = this.history.location;
    return `${path}${search}${hash}`;
  }

  /** 按当前地址重算匹配结果、规范化缺的参数、驱动 `main` 与会话（`history.listen` 与装配时都走它）。 */
  private readonly sync = (): void => {
    if (this.disposed) return;
    this.syncing = true;
    try {
      const base = this.redirectRootToSession(this.matchOf(this.history.location.pathname));
      // 前进 / 后退是用户显式落到某个地址：反向投影不覆盖它（否则 `back` 落到的旧地址会被会话改写）。
      const match = this.normalize(this.fromHistory ? base : this.projectSessionToAddress(base));
      this.current = match;
      this.selectPage(match);
      this.prefetch(match);
      this.projectScopeOf(match);
      this.notify();
      // 「地址 → 上游」跑完：通知同步订阅者（域侧只读同步自己的 store；不回写地址）。
      if (match !== undefined) for (const listener of this.syncListeners) listener(match);
    } finally {
      this.syncing = false;
    }
  };

  /**
   * 地址变了（push / replace / 前进后退）：唯一入口，按新地址驱动一次。
   *
   * `sync` 期间本行自己写地址（规范化、未匹配跳 `/`、反向投影）会被挡回——那一趟由外层 `sync`
   * 接着跑完；`action === "POP"` 是用户显式前进 / 后退，这一趟不做会话反向投影。
   * @param update - `history` 的这次变化。
   */
  private readonly onHistoryChange = (update: Update): void => {
    if (this.disposed || this.syncing) return;
    this.fromHistory = update.action === Action.Pop;
    try {
      this.sync();
    } finally {
      this.fromHistory = false;
    }
  };

  /**
   * 按地址匹配：**未匹配**就 `replace` 到 `/`（不留后退项）再按 root 匹配——不再有 404 视图。
   * @param pathname - `location.pathname`。
   * @returns 命中结果（永远有：root 一定在表里）。
   */
  private matchOf(pathname: string): RouterMatch | undefined {
    const match = matchRoute(this.routes, pathname);
    if (match !== undefined && this.strictOkOf(match)) return match;
    // 装配阶段表可能还没建全：先不回退，等装配阶段结束后的那次 `sync` 再判（见 `onInit`）。
    if (this.assembling) return undefined;
    // 未匹配（或严格校验不过）：`replace` 到 `/`（不留后退项，**不保留 query 与 hash**）。
    return this.replaceAndMatch("/", false);
  }

  /**
   * 严格参数校验：路由标了 `strict` 时，`slots` 关联里带 `param` 的参数值必须是该位置**已登记条目**
   * 的身份之一（如 `/conversations/{id}/{view}` 的 `view` 必须是已注册的视图条目）；不在候选集合里
   * 就当成未匹配（`matchOf` 会 `replace` 到 `/`）。
   *
   * 候选集合见 {@link allowedEntriesOf}：`@Slot` 元数据声明的 `entries` ∪ 已登记条目 id。一个位置的
   * 条目可能由多个上游包**先后登记**（先 `chat` 后 `trajectory`）：只登记了一段时另一个合法值仍在
   * 元数据全集里，不判未匹配；元数据没声明 `entries` 且还没有任何条目时不判失败（判据不足）。条目
   * 变化后 {@link onSlotEntriesChanged} 会再算一遍。
   * @param match - 匹配结果。
   * @returns 参数值都落在候选集合里（或候选集合为空）为 true。
   */
  private strictOkOf(match: RouterMatch): boolean {
    if (match.route.strict !== true) return true;
    for (const item of match.route.slots ?? []) {
      if (!isSlotSpec(item)) continue;
      const value = match.params[item.param];
      if (value === undefined) continue;
      const allowed = this.allowedEntriesOf(item.position);
      if (allowed.size > 0 && !allowed.has(value)) return false;
    }
    return true;
  }

  /**
   * 一个位置允许的条目身份集合：`@Slot` 元数据声明的 `entries`（位置的全集，生成物从上游注册点收集）
   * ∪ 该位置当前已登记的条目 id。
   *
   * 元数据是全集：一个位置的条目可能由多个上游包先后登记（`conversation.view` 先 `chat` 后
   * `trajectory`），只登记了一段时另一个合法值仍在元数据全集里，不判未匹配。元数据没声明 `entries`
   * 时只剩已登记条目；空集合表示判据不足（按「还没登记完」不判失败）。
   * @param position - 位置类。
   * @returns 允许的条目身份集合。
   */
  private allowedEntriesOf(position: PageRouteSlotSpec["position"]): ReadonlySet<string> {
    const declared = slotMetaOf(position)?.entries ?? [];
    const registered = this.slots
      .entries(slotKeyOf(position))
      .flatMap((entry) => (entry.options.id === undefined ? [] : [entry.options.id]));
    return new Set([...declared, ...registered]);
  }

  /** 路由 `slots` 关联里带 `param` 的位置键——这些位置的条目晚登记 / 变化会改变匹配与规范化。 */
  private watchedSlotKeys(): readonly string[] {
    const keys = new Set<string>();
    for (const route of this.routes) {
      for (const item of route.spec.slots ?? []) {
        if (isSlotSpec(item)) keys.add(slotKeyOf(item.position));
      }
    }
    return [...keys];
  }

  /** 位置上的条目变了（晚登记 / 撤销）：再算一次匹配与规范化。 */
  private readonly onSlotEntriesChanged = (): void => {
    if (this.disposed || this.syncing) return;
    this.sync();
  };

  /**
   * 页面路由登记变了（页面座位的 `@PageRoute` 登记 / 撤销）：重建表。
   *
   * 装配期不驱动（`main` 条目与表都在陆续登记，`selectPanel` 会撞未登记）：收尾行 `settled()` 统一驱动一次。
   * 装配之后晚登记的情况推到微任务再驱动——座位的 `onInit` 先登记路由、再注册它的 `main` 条目，两条都得落地。
   */
  private readonly onPageRoutesChanged = (): void => {
    if (this.disposed) return;
    this.rebuildRoutes();
    if (this.assembling) return;
    queueMicrotask(() => {
      if (this.disposed || this.assembling) return;
      this.sync();
    });
  };

  /** 订上当前表里 `slots` 关联带 `param` 的那些位置（表重建后要重订：新路由可能带新的位置关联）。 */
  private watchSlotEntries(): void {
    for (const dispose of this.disposeSlotEntries) dispose();
    this.disposeSlotEntries = this.watchedSlotKeys().map((key) =>
      this.slots.subscribe(key, this.onSlotEntriesChanged),
    );
  }

  /**
   * `/` 规范化到当前会话的地址：读 `session` 作用域的当前资源键（经 `SlotScopes` 台账，不认识域），
   * 把它填进表里带 `scope: "session"` 的那条路由；没有当前会话时**停在 `/`**（页面渲染新会话空态）。
   * @param match - 匹配结果。
   * @returns 规范化后的匹配结果。
   */
  private redirectRootToSession(match: RouterMatch | undefined): RouterMatch | undefined {
    if (match === undefined || match.route.path !== ROOT_PATH) return match;
    const key = this.currentSessionKeyOf();
    if (key === undefined) return match;
    const route = this.routes.find(
      (candidate) =>
        candidate.spec.scope === SESSION_SCOPE_NAME && candidate.spec.path !== ROOT_PATH,
    );
    if (route === undefined) return match;
    const name = routeParamNamesOf(route.spec.path)[0];
    if (name === undefined) return match;
    return this.replaceAndMatch(route.spec.path.replace(`{${name}}`, key));
  }

  /**
   * 订 `session` 作用域当前 adapter 的 `current`：会话**真正切换**（同一 adapter 换 binding）时 `sync` 一次——
   * 点侧栏切会话后地址跟着变，靠的就是这条。
   *
   * 「首次绑定 / 晚绑定」（上一次还没有当前会话）**不算切会话**：只 `sync` 不置 `sessionChanged`——
   * 真机刷新时当前会话的恢复晚于首次 `sync`，若当成切换会把 `/conversations/{id}/{view}` 的 `view` 段抹掉、
   * 把 `/settings/*` 跳成会话页。同值重绑（`next === lastSessionKey`）直接忽略。
   */
  private watchSession(): void {
    this.disposeSessionKey?.();
    this.disposeSessionKey = undefined;
    const adapter = this.scopes?.scopeOf(SESSION_SCOPE_NAME);
    if (adapter === undefined) {
      this.lastSessionKey = undefined;
      return;
    }
    this.lastSessionKey = sessionKeyOf(adapter.current.getSnapshot());
    this.disposeSessionKey = adapter.current.subscribe(() => {
      const next = sessionKeyOf(adapter.current.getSnapshot());
      if (next === this.lastSessionKey) return;
      const previous = this.lastSessionKey;
      this.lastSessionKey = next;
      // 首次绑定 / 晚绑定不算切会话（`/` 由 `redirectRootToSession` 规范化到会话地址，其它地址保持不动）。
      if (previous !== undefined) this.sessionChanged = true;
      this.sync();
    });
  }

  /**
   * 当前会话变化 → 地址（反向投影）：
   *
   * - root（`/`）：按「第一条 `scope: "session"` 的路由」`replace` 到 `/conversations/{id}`；
   * - 会话页（`route.scope === "session"`）：用**当前命中的那条**派生地址，`view` 等其它参数原样保留；
   *   会话参数已是当前键就**不动地址**（否则 `push` 到的 `/conversations/{id}/{view}` 会被当场改回，
   *   刷新时 `current` 晚绑定到地址里的那个会话也会把 `view` 段抹掉）；没变（`!changed`）同样不动；
   * - 其它页面（`/settings/*`、`/conversations` 列表这类全局面板）**不改地址**：全局面板保持当前会话。
   *
   * 作用域键是**真实会话 id** 时才写（新会话空态不写）；写回走 `replace`（不增后退项）。
   * @param match - 匹配结果。
   * @returns 投影后的匹配结果。
   */
  private projectSessionToAddress(match: RouterMatch | undefined): RouterMatch | undefined {
    const changed = this.sessionChanged;
    this.sessionChanged = false;
    if (match === undefined) return match;
    const key = this.currentSessionKeyOf();
    if (key === undefined) return match;
    const isRoot = match.route.path === ROOT_PATH;
    const isSessionPage = match.route.scope === SESSION_SCOPE_NAME;
    // 全局面板页（`/settings/*`、`/conversations` 列表）：只有「当前会话变了」（切会话 / `openSession`）
    // 才离开面板到会话地址；其它同步不动地址。
    if (!isRoot && !isSessionPage && !changed) return match;
    // 会话页且（会话没变，或地址里的会话参数**已经是当前会话键**——刷新时 `current` 晚绑定、同会话重绑）：
    // 都不动地址（保留 `view` 段 —— 子视图的地址是用户显式 push / 深链的）。
    if (isSessionPage && (!changed || this.scopeParamValueOf(match) === key)) return match;
    // 真切会话（`changed`，且地址里的会话参数不是新键）→ 默认会话地址（**不带 view 段**：切会话回默认视图）；
    // 否则 root 也落到同一条。
    const route = this.routes.find(
      (candidate) =>
        candidate.spec.scope === SESSION_SCOPE_NAME && candidate.spec.path !== ROOT_PATH,
    );
    if (route === undefined) return match;
    const name = routeParamNamesOf(route.spec.path)[0];
    if (name === undefined) return match;
    const target = route.spec.path.replace(`{${name}}`, key);
    if (this.history.location.pathname === target) return match;
    return this.replaceAndMatch(target);
  }

  /**
   * `session` 作用域当前绑定的资源键（经框架的 `SlotScopes` 台账读；拿不到就是没有当前会话）。
   * @returns 会话键，或 `undefined`。
   */
  private currentSessionKeyOf(): string | undefined {
    return sessionKeyOf(this.scopes?.scopeOf(SESSION_SCOPE_NAME)?.current.getSnapshot());
  }

  /**
   * 把规范化 / 回退后的地址写回（`replaceState`，不新增后退项）并按它重新匹配。
   * @param path - 要写回的路径。
   * @param keepQuery - 是否保留当前的 query 与 hash（规范化保留；未匹配跳 `/` 不保留）。
   * @returns 新地址上的命中结果。
   */
  private replaceAndMatch(path: string, keepQuery = true): RouterMatch | undefined {
    this.history.replace(keepQuery ? this.addressWith(path) : path);
    return matchRoute(this.routes, this.history.location.pathname);
  }

  /**
   * 规范化：地址缺一个由位置条目给值的参数（`/settings` 缺分节）时，按注册表里第一个条目补上并
   * `replaceState`（不新增后退项）。**不可解析的参数值保留地址**（页面自己显示错误态，不静默改地址）。
   * @param match - 匹配结果。
   * @returns 规范化后的匹配结果。
   */
  private normalize(match: RouterMatch | undefined): RouterMatch | undefined {
    if (match === undefined) return undefined;
    if (this.missingParamOf(match) === undefined) return match;
    const route = this.routes.find((candidate) => candidate.spec === match.route);
    if (route === undefined) return match;
    const path = this.addressOfRoute(route);
    if (path === undefined) return match;
    return this.replaceAndMatch(path);
  }

  /**
   * 命中结果里「缺的那个参数」（`slots` 关联里带 `param`、而地址里没有它的值）。
   * @param match - 匹配结果。
   * @returns 那个关联项，或 `undefined`（参数齐了，或这条路由没有位置关联的参数）。
   */
  private missingParamOf(match: RouterMatch): PageRouteSlotSpec | undefined {
    for (const item of match.route.slots ?? []) {
      if (!isSlotSpec(item)) continue;
      if (match.params[item.param] === undefined) return item;
    }
    return undefined;
  }

  /**
   * 一条路由的地址：参数段按它 `slots` 关联的位置条目第一个值填上。
   * @param route - 解析过的路由。
   * @returns 地址；参数填不上（没有关联，或位置里还没有条目）时是 `undefined`（不猜）。
   */
  private addressOfRoute(route: ParsedRoute): string | undefined {
    let path = route.spec.path;
    for (const segment of route.segments) {
      if (segment.kind !== "param") continue;
      const spec = (route.spec.slots ?? []).find(
        (item): item is PageRouteSlotSpec => isSlotSpec(item) && item.param === segment.name,
      );
      if (spec === undefined) return undefined;
      const value = this.firstEntryOf(spec.position);
      if (value === undefined) return undefined;
      path = path.replace(`{${segment.name}}`, value);
    }
    return path;
  }

  /**
   * 一个位置的缺省条目身份：该位置**已登记的条目**里按 `order` 升序取第一条（同序保持注册顺序）。
   *
   * 通用口径：不认识任何具体位置（不特判设置分节，路由行也不依赖设置的分节读口）——`slots` 关联带
   * `param` 的缺参数取值走它，与设置壳的分节导航同一个排序口径。
   * @param position - 位置类。
   * @returns 第一个条目的身份（`list` 的 `id` 或 `keyed` 的键），或 `undefined`（位置里还没有条目）。
   */
  private firstEntryOf(position: PageRouteSlotSpec["position"]): string | undefined {
    const rows = this.slots
      .entries(slotKeyOf(position))
      .flatMap((entry, index) => {
        const id = entry.options.id ?? entry.options.key;
        return id === undefined ? [] : [{ id, order: entry.options.order ?? 0, index }];
      })
      .toSorted((left, right) => left.order - right.order || left.index - right.index);
    return rows[0]?.id;
  }

  /**
   * 把命中结果落到 `main` 的选中项：root 回当前会话，其余选它那条的 key。
   * @param match - 当前匹配结果。
   */
  private selectPage(match: RouterMatch | undefined): void {
    const key = match === undefined ? null : activePanelKeyOf(match.route);
    if (key === null) {
      this.layout.selectPanel(null);
      return;
    }
    if (!isMainPanelId(key)) throw new Error(`[router] 路由表里的 key 不能为空（"${key}"）`);
    this.layout.selectPanel(key);
  }

  /**
   * 地址参数值按作用域名投射：匹配到带 `scope` 的路由、且地址带了那个参数段时，调该作用域的 opener
   * （`ScopeOpeners.open(scope, 参数值)`）。路由行**不认任何 `main` 键**：作用域名由页面自己声明；
   * 没有该作用域的注册就跳过；同一个值不重复投射。
   * @param match - 当前匹配结果。
   */
  private projectScopeOf(match: RouterMatch | undefined): void {
    const scope = match?.route.scope;
    const key =
      match === undefined || scope === undefined ? undefined : this.scopeParamValueOf(match);
    if (scope === undefined || key === undefined) {
      // 离开带 `scope` 的页面（或那条地址没有参数值）：清掉去重——回到同一地址时会重新投射。
      this.openedScope = undefined;
      return;
    }
    const opened = `${scope}\u0000${key}`;
    if (opened === this.openedScope) return;
    this.openedScope = opened;
    this.scopeOpeners?.open(scope, key);
  }

  /**
   * 路径里**第一个**参数段的值（页面的 `scope` 声明说的就是它）。
   * @param match - 当前匹配结果。
   * @returns 参数值；地址里没有参数段的值时是 `undefined`。
   */
  private scopeParamValueOf(match: RouterMatch): string | undefined {
    for (const name of routeParamNamesOf(match.route.path)) {
      const value = match.params[name];
      if (value !== undefined) return value;
    }
    return undefined;
  }

  /**
   * 预取：进入页面时**并行**发起「页面自身的 loader」与它 `slots` 关联位置上会被渲染的条目的 loader。
   *
   * 带 `param` 的关联只取条目身份等于参数值的那一个（`/settings/models` 只拉 models 那一个分节）；
   * 不带 `param` 的取该位置的全部登记；不展开子位置（`slots` 里没列的位置不拉）。
   * @param match - 当前匹配结果。
   */
  private prefetch(match: RouterMatch | undefined): void {
    if (match === undefined) return;
    // 页面自身在 `main` 位置、条目身份是这条路由的 key。
    this.prefetchAt(slotKeyOf(MainSlot), match.route.key);
    for (const item of match.route.slots ?? []) {
      const position = isSlotSpec(item) ? item.position : item;
      this.prefetchAt(slotKeyOf(position), isSlotSpec(item) ? match.params[item.param] : undefined);
    }
  }

  /**
   * 预取一个位置上命中条目的 loader（已有的组件不重复请求）。
   * @param positionKey - 位置键。
   * @param entry - 条目身份；`undefined` 表示这个位置的全部登记。
   */
  private prefetchAt(positionKey: string, entry: string | undefined): void {
    for (const registration of this.registrar.seatLoadersOf(positionKey)) {
      if (entry !== undefined && registration.entry !== entry) continue;
      void prefetchSeatLoader(registration);
    }
  }

  /**
   * 上游自发变化（点侧栏切面板、关右栏标签）→ 把地址规范化写回（`replaceState`，不新增后退项）。
   *
   * 只在这条变化不是路由行自己驱动的、且确实与当前地址不一致时才写；反查不到地址时不写。
   */
  private readonly onPanelInfo = (): void => {
    if (this.syncing || this.disposed || this.current === undefined) return;
    const active = this.layout.panelInfo.getSnapshot().activePanelId;
    // 「这条路由期望的 activePanelId」与 `selectPage` 同一口径：root 与 `activePanel: "none"` 的页面
    // 本来就该是 `null` —— 不能把它当成「上游自发变化」而把地址改回 `/`（那会丢 `view` 段）。
    if (active === activePanelKeyOf(this.current.route)) return;
    const path = this.pathOfPanel(active);
    if (path === undefined) return;
    // 写地址即经 `history.listen` 触发一次 `sync`（不另叫一次）。
    this.history.replace(this.addressWith(path));
  };

  /**
   * 一个 `main` 选中项对应的地址（反查路由表）。
   * @param active - 选中的 `main` 键，或 `null`（当前会话）。
   * @returns 地址；没有对应路由时是 `undefined`（不写回）。
   */
  private pathOfPanel(active: string | null): string | undefined {
    if (active === null) return "/";
    const route = this.routes.find(
      (candidate) => candidate.spec.path !== ROOT_PATH && candidate.spec.key === active,
    );
    return route === undefined ? undefined : this.addressOfRoute(route);
  }

  /** 通知订阅者（匹配结果或 query 变了）。 */
  private notify(): void {
    // `Set` 的迭代在删除元素时是安全的：listener 退订自己不会漏掉别的 listener。
    for (const listener of this.listeners) listener();
  }

  /** 装配期校验：表里每条非 root 的 key 在 `main` 位置都要有条目（root 条目豁免，lead 已定）。 */
  private validateAgainstMain(): void {
    const mainKeys = new Set(
      this.slots
        .entries(slotKeyOf(MainSlot))
        .flatMap((entry) => (entry.options.key === undefined ? [] : [entry.options.key])),
    );
    for (const route of this.routes) {
      if (route.spec.path === ROOT_PATH) continue;
      if (!mainKeys.has(route.spec.key))
        throw new Error(
          `[router] 路由表里 "${route.spec.path}" 的 key "${route.spec.key}" 在 main 位置没有条目`,
        );
    }
  }
}
