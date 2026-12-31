// 会话管理页的两层视图（会话 / 统计）与地址：**地址是 tab 的真源**。
//
// 两条地址（都挂 `main` 的 `conversations` 格）：
// - `/conversations`（`SESSIONS_PATH`）：会话列表——写在页面座位 `ConversationsPage` 的 `@PageRoute` 上；
// - `/conversations/stats`（`STATS_PATH`）：用量统计——由 `ConversationsStatsRoute` 这一行登记到同一个 `main` 键上。
//
// 与会话壳 `/conversations/{id}` 不冲突：路由匹配「静态段优先于参数段」（`router/table.ts` 的 `outranks`），
// 所以 `/conversations/stats` 命中统计、`/conversations/<任意 id>` 仍归会话壳。
//
// 切 tab 走 `router.push`（用户动作，新增后退项：浏览器后退回到上一个视图）；深链 / 前进后退都只读地址。
// 地址认不出（不是这两条之一）就回退到会话（不写地址）。
//
// 路由行（`Router`）在装配面排在页面座位之后：页面座位自己 `inject.optional(Router)` 会把路由行排到它前面，
// 于是路由行的装配期校验（地址表 ↔ `main` 条目）读不到这个座位（设置页 `bindRouter` 是同一个理由）。
// 所以拆成两个行：无依赖的盒子（座位注入它）+ 排在座位之后的路由桥（它 `inject.optional(Router)`，把路由面
// 填进盒子）。不装路由行时盒子留空，页面退化为本地 tab 状态、不写地址。
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import { Router, SlotRegistrar } from "@morlay/zephyr-ui/contract";
import { PANEL_ID } from "./locales.ts";

/** 会话列表的地址（页面座位的 `@PageRoute` 声明的就是这一条）。 */
export const SESSIONS_PATH = "/conversations";

/** 用量统计的地址（同一个 `main` 键 `conversations` 的第二条地址）。 */
export const STATS_PATH = "/conversations/stats";

/** 一层视图：会话列表 / 用量统计。 */
export type PageView = "sessions" | "usage";

/** 地址路径 → 视图（只认统计那一条，其余回退到会话）。 */
export function viewOfPath(pathname: string | undefined): PageView {
  return pathname === STATS_PATH ? "usage" : "sessions";
}

/** 视图 → 地址（切 tab 要 push 的那一条）。 */
export function pathOfView(view: PageView): string {
  return view === "usage" ? STATS_PATH : SESSIONS_PATH;
}

/** 页面注入的路由面：tab 状态的读口、导航口与订阅口。 */
export interface ConversationsRoute {
  /** 当前地址的视图（认不出的地址回退到会话）。 */
  view(): PageView;
  /** 切视图：写地址（`push`，新增后退项）。 */
  go(view: PageView): void;
  /** 订阅地址变化（页面用 `useSyncExternalStore` 接渲染）。 */
  subscribe(listener: () => void): () => void;
}

/**
 * 路由面的实现：读当前命中的那条地址、切视图写地址、订阅 `Router.onChange`。
 * @param router - 路由行的对外面。
 * @returns 路由面。
 */
export function routeOf(router: Router): ConversationsRoute {
  return {
    view: () => viewOfPath(router.match()?.route.path),
    go: (view) => {
      router.push(pathOfView(view));
    },
    subscribe: (listener) => router.onChange(listener),
  };
}

/** 路由面的盒子（无依赖）：页面座位注入它，路由桥在 `onInit` 里把路由面填进去。 */
@Injectable()
export class ConversationsRouterBox {
  /** 路由面；没装路由行时是 `undefined`（页面退化为本地 tab 状态）。 */
  route: ConversationsRoute | undefined = undefined;
}

/** 路由桥：把 `Router` 接成盒子里的路由面（排在页面座位之后，见文件头）。 */
@Injectable()
export class ConversationsRouterLink implements OnInit, OnDispose {
  private readonly box = inject(ConversationsRouterBox);

  /** 路由行（可选：不装路由行时盒子留空）。 */
  private readonly router = inject.optional(Router);

  onInit(): void {
    const router = this.router;
    this.box.route = router === undefined ? undefined : routeOf(router);
  }

  onDispose(): void {
    this.box.route = undefined;
  }
}

/**
 * 统计那条地址（`/conversations/stats`）的登记：它是同一个 `main` 键（`conversations`）的第二条地址。
 *
 * 为什么是一条行而不是第二个座位：同一个 `main` 键（keyed 位置）只能有一个条目，而 `@PageRoute` 一个座位类
 * 只声明一条地址。`SlotRegistrar.registerPageRoute` 是公开的登记面（路由表那份真源），这一行把第二条地址
 * 登记到同一个 key 上——路由表里两条同 key 的地址，`main` 的条目仍只有一条（侧栏 nav 照旧挂 `conversations`）。
 */
@Injectable()
export class ConversationsStatsRoute implements OnInit, OnDispose {
  private readonly registrar = inject(SlotRegistrar);

  private dispose: (() => void) | undefined;

  onInit(): void {
    this.dispose = this.registrar.registerPageRoute({ path: STATS_PATH, key: PANEL_ID });
  }

  onDispose(): void {
    this.dispose?.();
    this.dispose = undefined;
  }
}
