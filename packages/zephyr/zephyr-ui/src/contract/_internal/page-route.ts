// 契约归属：本仓自造 —— 上游没有「页面路由」这一面（页面 = `main` 位置的一个键 + 一条地址，是本仓的机制）。
//
// 页面路由的**类型面**：`@PageRoute(path, { slots? })` 装饰器与它的元数据读口、装配期登记的形状、
// 只读表读口。地址的声明在座位类上（一份真源）：`SlotSeat.onInit` 把声明登记到 `SlotRegistrar`，
// 路由行装配期从登记表建内存地址表。设计见 `.agents/designs/20261222-前端路由机制.md`。
import { Injectable } from "@morlay/zephyr";
import type { SlotClassLike, SlotScopeName, SlotSeatClass } from "./slots/slot.ts";

/** 位置元数据里「按哪个路由参数取条目」的那一项（`/settings/{section}` → `param: "section"`）。 */
export interface PageRouteSlotSpec {
  /** 这个页面会渲染的位置。 */
  readonly position: SlotClassLike;
  /** 路由参数的名字：只加载该参数命中的条目（条目身份等于地址里这个参数的值）。 */
  readonly param: string;
}

/** 一个页面的 `slots` 关联：每项是位置类或 `{ position, param }`。 */
export type PageRouteSlots = readonly (SlotClassLike | PageRouteSlotSpec)[];

/** 路由表的一条：地址模式 → `main` 的条目键 → 它要预取的位置。 */
export interface PageRouteSpec {
  /** 地址模式：以 `/` 开头，或 `""`（root，当前会话）；`{id}` 形式的段是参数段；不支持 `.`。 */
  readonly path: string;
  /** `main` 位置的条目身份（同一 `key` 可被多条路径引用）。 */
  readonly key: string;
  /** 这个页面会渲染哪些位置（路由层据此预取那些位置上条目的 loader）；不传递。 */
  readonly slots?: PageRouteSlots;
  /** 这条地址的参数值是哪个插槽作用域的资源键（与 `@SlotScope({ name })` 同名）；没声明就不投射。 */
  readonly scope?: SlotScopeName;
  /**
   * 严格参数校验：`slots` 关联里带 `param` 的参数值必须是该位置**已登记条目**的身份之一；
   * 不在集合里就当成未匹配（`replace` 到 `/`）。不标就是宽松（如 `/settings/{section}` 保留地址显示错误态）。
   */
  readonly strict?: boolean;
  /**
   * 「这条页面等价于**无全局面板**」：路由行选中它时调 `selectPanel(null)`（而不是 `selectPanel(key)`）。
   *
   * 上游语义里 `activePanelId === null` 就是「显示会话」（`main` 的 `conversation` 键）——会话页
   * （`/conversations/{id}` 与它的子视图）该走这一档，否则右栏这类按 `activePanelId === null` 判断
   * 「是否在会话视图」的消费者会把会话页当成全局面板。
   */
  readonly activePanel?: "none";
}

/** 路由表：路由行装配期建出来的那一份（只读面）。 */
export type PageRouteTable = readonly PageRouteSpec[];

/** root 条目的 `path`（当前会话）。 */
export const ROOT_PAGE_PATH = "";

/**
 * 只读表读口：路由行装配期把建好的地址表放进这里，**座位**（侧栏设置入口、设置壳这类非路由行的
 * 消费方）按它反查地址。
 *
 * 由 `provideRouter()` 的清单提供；不装路由行时它不存在（消费方一律 `inject.optional`）。
 */
@Injectable()
export abstract class PageRouteTableRef {
  /**
   * 路由行的内存地址表：**由路由行装配期填一次**（卸载时清空），其余消费方（座位）只读它反查地址。
   *
   * 字段本身可写是接缝需要（路由行是唯一的写方，不用反射去改只读字段）。
   */
  abstract table: PageRouteTable;
}

/** 页面路由声明的元数据键（`Symbol.for`：跨包读取靠它，不靠类名）。 */
export const kPageRoute = Symbol.for("zephyr.page-route");

/** 已知的插槽作用域名（上游 `SlotScope` 的三档）：`@PageRoute` 的 `scope` 必须是其中之一。 */
export const KNOWN_SCOPE_NAMES: readonly SlotScopeName[] = ["root", "session-maybe", "session"];

/**
 * 一个值是不是已知的插槽作用域名（`SlotScope` 的三档之一）。
 * @param value - 待判的值。
 * @returns 是作用域名则为 true。
 */
export function isSlotScopeName(value: unknown): value is SlotScopeName {
  return typeof value === "string" && KNOWN_SCOPE_NAMES.some((name) => name === value);
}

/** `@PageRoute` 的选项。 */
export interface PageRouteOptions {
  /** 这个页面会渲染哪些位置（路由层据此预取那些位置上的条目 loader）；不传递。 */
  readonly slots?: PageRouteSlots;
  /**
   * 这条地址的参数值是**哪个插槽作用域**的资源键（与 `@SlotScope({ name })` 同名，如 `"session"`）。
   *
   * 声明了它，路由行在地址带参数时把**路径第一个参数段**的值投射到那个作用域（`ScopeOpeners.open`）；
   * 路由行因此不认任何 `main` 键。声明了 `scope` 却没有参数段在装配期抛。
   */
  readonly scope?: SlotScopeName;
  /**
   * 严格参数校验：`slots` 关联里带 `param` 的参数值必须是该位置**已登记条目**的身份之一；
   * 不在集合里就当成未匹配（`replace` 到 `/`）。不标就是宽松（如 `/settings/{section}` 保留地址显示错误态）。
   */
  readonly strict?: boolean;
  /** 「这条页面等价于无全局面板」：`selectPanel(null)`（会话页 / 它的子视图用这一档）。 */
  readonly activePanel?: "none";
}

/**
 * 一个座位类上的页面路由声明（运行期读）：地址模式 + 它要预取的位置。
 *
 * `path` 是单条地址模式；页面的地址由这一个座位类声明（地址声明只有这一份真源）。
 */
export interface PageRouteDeclaration extends PageRouteOptions {
  /** 地址模式（`/` 开头或 `""`；`{id}` 是参数段；不支持 `.`）。 */
  readonly path: string;
}

/** 一次页面路由的**装配期登记**：座位类的声明 + 它的 `main` 条目键（取 `@Seat(MainSlot, { entry })`）。 */
export interface PageRouteRegistration extends PageRouteDeclaration {
  /** `main` 的条目键（与 `@Seat` 的条目同一个）。 */
  readonly key: string;
}

/**
 * 声明「这个座位是一个页面」：它绑哪条地址、要预取哪些位置。
 *
 * 标在 `SlotSeat<MainSlot>` 的子类上（与 `@Seat` 同一个类）：`main` 的条目键取 `@Seat(MainSlot, { entry })`
 * 的那一格，地址模式由这里的 `path` 给——装配期由 `SlotSeat.onInit` 登记到 `SlotRegistrar`（一份真源）。
 * `path` 写法不对、含 `.`、同 `path` 两条、来源不是 `main` 座位、`scope` 却不是非空字符串或没有参数段，
 * 装配期就抛。
 * @param path - 地址模式（`/` 开头或 `""`；`{id}` 是参数段；不支持 `.`）。
 * @param options - `slots` 关联与 `scope`（作用域名，如 `"session"`，与 `@SlotScope({ name })` 同名）。
 * @returns 类装饰器（legacy 形态，与 `@Seat` 同时可用）。
 */
export function PageRoute(
  path: string,
  options: PageRouteOptions = {},
): (target: SlotSeatClass<SlotClassLike>) => void {
  return (target) => {
    const declaration: PageRouteDeclaration = {
      path,
      ...(options.slots === undefined ? {} : { slots: options.slots }),
      ...(options.scope === undefined ? {} : { scope: options.scope }),
      ...(options.strict === true ? { strict: true } : {}),
      ...(options.activePanel === undefined ? {} : { activePanel: options.activePanel }),
    };
    Reflect.set(target, kPageRoute, declaration);
  };
}

/**
 * 一个类 / 对象的可读名字（错误消息里点名用）。
 * @param target - 类。
 * @returns 类名，读不到时是 `"?"`。
 */
function nameOf(target: object): string {
  const name: unknown = Reflect.get(target, "name");
  return typeof name === "string" ? name : "?";
}

/**
 * 读一个座位类上的页面路由声明。
 * @param target - 座位类。
 * @returns 声明，或 `undefined`（没标 `@PageRoute`）。
 */
export function pageRouteDeclarationOf(target: object): PageRouteDeclaration | undefined {
  const found: unknown = Reflect.get(target, kPageRoute);
  if (typeof found !== "object" || found === null) return undefined;
  const path: unknown = Reflect.get(found, "path");
  if (typeof path !== "string") return undefined;
  const slots = slotsOf(Reflect.get(found, "slots"));
  const scope: unknown = Reflect.get(found, "scope");
  if (scope !== undefined && !isSlotScopeName(scope))
    throw new Error(
      `[router] ${nameOf(target)} 的 @PageRoute scope "${typeof scope === "string" ? scope : "?"}" 不是已知的作用域名（${KNOWN_SCOPE_NAMES.join(" / ")}）`,
    );
  const strict = Reflect.get(found, "strict") === true;
  const activePanel: unknown = Reflect.get(found, "activePanel");
  return {
    path,
    ...(slots === undefined ? {} : { slots }),
    ...(scope === undefined ? {} : { scope }),
    ...(strict ? { strict } : {}),
    ...(activePanel === "none" ? { activePanel } : {}),
  };
}

/**
 * 把反射读到的 `slots` 收成 `PageRouteSlots`（不是数组就给 `undefined`；成员不是位置类 / 对象就滤掉）。
 * @param value - 反射读到的值。
 * @returns `slots` 关联，或 `undefined`。
 */
function slotsOf(value: unknown): PageRouteSlots | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter(
    (item): item is SlotClassLike | PageRouteSlotSpec =>
      typeof item === "function" || (typeof item === "object" && item !== null),
  );
}
