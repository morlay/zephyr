// 契约归属：本仓自造 —— 上游的主面板是内存选择（`layout.selectPanel`），地址面是本仓另立的能力。
//
// 路由行的对外面：匹配结果、query 键域读写与导航。实现是 `@morlay/zephyr-ui/ui` 的 `RouterDefault`，
// 装配入口是同一出口的 `provideRouter`（签名见 {@link ProvideRouter}）；`provideUi()` 不含这一行。
import { Injectable, type ProviderEntry, type ProviderFeature } from "@morlay/zephyr";
import type { History } from "history";
import type { PageRouteSpec } from "./page-route.ts";

/** 路径参数：`{id}` 段解析出来的那张表；没有参数段时是空对象。 */
export type RouterParams = Readonly<Record<string, string>>;

/** 一条匹配结果：命中的那条路由（值，来自路由表）与它的参数。 */
export interface RouterMatch {
  /** 命中的路由表条目。 */
  readonly route: PageRouteSpec;
  /** 路径参数。 */
  readonly params: RouterParams;
}

/**
 * query 里一个命名空间的读写口。
 *
 * 键按旁路名分区（`right.*` 归右栏，列表页筛选用页面自己的命名空间）；读写都按短名（不带前缀）。
 * 命名空间之外的键原样保留：读写不规范化掉不认识的键。
 */
export interface RouterQueryZone {
  /**
   * 读一个键。
   * @param key - 短名（不带 `命名空间.` 前缀）。
   * @returns 值，没有就是 `undefined`。
   */
  read(key: string): string | undefined;

  /**
   * 写一个键（`undefined` 清掉它）；写回是规范化（`replaceState`），不新增后退项。
   * @param key - 短名（不带 `命名空间.` 前缀）。
   * @param value - 值；`undefined` 清掉该键。
   */
  write(key: string, value: string | undefined): void;

  /**
   * 这个命名空间当前的全部键。
   * @returns 短名 → 值。
   */
  entries(): Readonly<Record<string, string>>;
}

/**
 * 路由行的对外面：地址是主路由与旁路状态的真源，它是那份状态的读口与导航入口。
 *
 * ⚠️ **不装路由行时本契约不存在**（那一形态下地址恒为 `/`，上游内存行为不变）：
 * 消费方一律 `inject.optional(Router)` 并自带 absent 分支。
 */
@Injectable()
export abstract class Router {
  /**
   * 当前地址的匹配结果。
   * @returns 命中结果；地址没有命中任何一条路由时是 `undefined`（前端 404 视图）。
   */
  abstract match(): RouterMatch | undefined;

  /**
   * 订阅路由状态的变化（地址变、匹配结果变）。
   * @param listener - 变化回调。
   * @returns 退订函数。
   */
  abstract onChange(listener: () => void): () => void;

  /**
   * 一个命名空间的 query 读写口。
   * @param namespace - 旁路名（`right` 归右栏；页面自己的筛选用自己的命名空间）。
   * @returns 读写口。
   */
  abstract query(namespace: string): RouterQueryZone;

  /**
   * 用户动作的导航：`pushState`，新增后退项并驱动状态。
   * @param path - 地址（路径与它自带的 query）。
   */
  abstract push(path: string): void;

  /**
   * 规范化回写：`replaceState`，不新增后退项（缺分节的重定向、上游自发变化的写回）。
   * @param path - 地址（路径与它自带的 query）。
   */
  abstract replace(path: string): void;

  /**
   * 订阅「地址 → 上游」同步完成（每次地址解析并把同步表跑完之后调一次）。
   *
   * 给「由**域**把地址里的某个参数同步到自己的 store」用（如会话域在 `ConversationShellStore` 里订阅
   * `route.scope === "session"` 时按 `params.view` 调 `setView`）——框架层不认识域，也不认识那个键；
   * 订阅方**只读**（不回写地址）：地址仍是唯一真源。
   * @param listener - 同步完成回调，参数是这次解析出的命中结果（含 `route` 与 `params`）。
   * @returns 退订函数。
   */
  abstract subscribeApplied(listener: (match: RouterMatch) => void): () => void;
}

/**
 * `provideRouter` 的签名（实现在 `@morlay/zephyr-ui/ui`）：**不收参数**（地址在座位类上，装配期登记），
 * 只叠 feature，出 provider 清单。
 *
 * 契约面只定形状，实现那边把它钉在导出的 `provideRouter` 上（`: ProvideRouter`）。
 */
export type ProvideRouter = (...features: ProviderFeature[]) => ProviderEntry[];

/**
 * 地址驱动的注入面：一条 `history` 包的 history 实例（`history` 是 react-router 的底层依赖）。
 *
 * 路由行只经它读地址、写地址（`push` / `replace`）与听所有地址变化（`listen`，`action === "POP"` 即
 * 前进 / 后退）。默认实现是浏览器那条 `createBrowserHistory()`（由 `provideRouter()` 的清单提供，
 * 浏览器是唯一的生产实现）；测试覆盖成 `createMemoryHistory({ initialEntries })`，于是路由行的全部
 * 地址行为能在单测里驱动，不依赖 DOM 的 `popstate`。
 */
@Injectable()
export abstract class RouterHistory {
  /** 这条 history（地址读、写入与监听全经它）。 */
  abstract readonly history: History;
}
