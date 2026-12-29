// 契约归属：本仓自造 —— 上游没有位置令牌这一面（它只有按字符串键的 SlotCore），座位与作用域声明是本仓的机制。
//
// 插槽的**唯一类型面**：位置是一份可注入的令牌 + 渲染面，作用域由装配决定，座位继承 `SlotSeat<位置>`。
//
// 与 zephyr 的既有模型一致：
//   - 位置类 = 契约（`@Slot` 声明元数据；DI 名 `slot:<key>`）——父用 `inject(位置)` 拿到渲染面；
//   - 座位 = 实现（`@Seat()` + `extends SlotSeat<typeof 位置>`）——owner 由位置类型约束；
//   - 作用域 = `@SlotScope` 声明的适配器（`scope.ts`）+ `extends ScopedSlotPosition<Owner, Seats>`——核心不认识具体作用域名。
// 子位置不写进父的类型：父要渲染哪个位置就 `inject` 哪个，与「按需注入」同一条纪律。
//
// 不做「从形状算类型」的推导：owner / seats / 子表都是显式类型实参，只有「从位置类取 owner 与 seats」两处推断。
// 上游词汇不出这个面：`StoredEntry` / `spec` 在这里是 `SlotEntry` / `SlotDeclared`，由适配层翻译。
import type {
  ChainRenderOpts,
  GlobalStandardProps,
  InjectFace,
  PropsRenderSlots,
  PropsStore,
  RootStandardSourceContribution,
  SlotKind,
  SlotMap,
  SlotScope,
  StoreDecl,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import type { ReactNode } from "react";
import type { LocaleDictionaryClass, TranslateOfDictionary } from "../locale.ts";
import {
  ROOT_PAGE_PATH,
  isSlotScopeName,
  pageRouteDeclarationOf,
  type PageRouteRegistration,
} from "../page-route.ts";
// 加载壳与 `SlotSeat` 同在 contract 面（跨到 `ui/` 既无合法说明符，又会与 `ui → contract` 成环）。
import {
  seatLoaderShellOf,
  type SeatLoaderRegistration,
  type SeatLoaderCache,
  type SeatLoaderLoad,
} from "./seat-loader.ts";

/** 基数与作用域名是双方共享的词（上游 `SlotMap` 里那两档）。作用域名另叫 `SlotScopeName`：`SlotScope` 是作用域声明装饰器的名字。 */
export type { SlotKind, SlotScope as SlotScopeName };

declare const ownerOf: unique symbol;

declare const seatsOf: unique symbol;

declare const entriesOf: unique symbol;

declare const noOwner: unique symbol;

/**
 * 「这个位置没有 owner props」。
 *
 * 不用 `object`：`A | object` 会被吸收成 `object`，渲染点的 owner 参数就失去校验。
 */
export interface NoOwner {
  readonly [noOwner]?: never;
}

/** 一次渲染点的选项。 */
export interface RenderOpts {
  /** 空占位。 */
  readonly fallback?: ReactNode;
  /** keyed 位置的格。 */
  readonly entryKey?: string;
  /** 只渲染这一个 list 项。 */
  readonly only?: string;
}

/** 某个位置现有的一条注册项。 */
export interface SlotEntry {
  /** 谁注册的（诊断标签）。 */
  readonly registrant?: string;
  /** keyed 的格 / list 的 id。 */
  readonly entry?: string;
  /** list / hoc 的排序。 */
  readonly order?: number;
  /** 影子优先级（同格内越小越先）。 */
  readonly priority: number;
  /** 是否正被这一格渲染。 */
  readonly active: boolean;
}

/** 一个位置的声明读数。 */
export interface SlotDeclared {
  /** 基数。 */
  readonly kind: SlotKind;
  /** 数据作用域。 */
  readonly scope: SlotScope;
  /** 它声明了哪些子位置的键。 */
  readonly children: readonly string[];
}

/** 全局标准 seats（每条内容都拿得到的 hook）。 */
export type GlobalSeats = GlobalStandardProps;

/**
 * 一个插槽位置：既是 DI 令牌（`inject(位置)` 拿渲染面），也是座位的 owner / seats 来源。
 *
 * `Owner` 是父在渲染点上给的那份 props；`Seats` 是这个位置收到的标准 seats（由作用域基类给）。
 * 这些成员由装配 provide 的实现给出，生成物里只写 `@Slot` 与 `extends`。
 */
export abstract class SlotPosition<
  Owner extends object = NoOwner,
  Seats extends object = GlobalSeats,
  Entries extends string = string,
> {
  declare readonly [ownerOf]?: Owner;
  declare readonly [seatsOf]?: Seats;
  declare readonly [entriesOf]?: Entries;

  /**
   * 渲染这个位置。
   * @param owner - 该位置的 owner props。
   * @param opts - 空占位与按项过滤。
   * @returns 渲染结果。
   */
  abstract render(owner: Owner, opts?: RenderOpts): ReactNode;

  /** @returns 这个位置现有的注册项。 */
  abstract entries(): readonly SlotEntry[];

  /** @returns 这个位置的声明读数（未声明时为 `undefined`）。 */
  abstract declared(): SlotDeclared | undefined;

  /** @returns 这个位置当前的版本号（单调）。 */
  abstract version(): number;

  /**
   * 订阅这个位置的注册变化（同 tick 的多次变化合成一次）。
   * @param listener - 变化回调。
   * @returns 退订函数。
   */
  abstract onChange(listener: () => void): () => void;
}

/** 任意位置类（读面与 `replaces` 这类不参与推导的位置用它）。 */
export type SlotClassLike = abstract new (...args: never[]) => object;

/** 从位置类取它的 owner props。 */
export type OwnerOfSlot<T> = T extends abstract new (
  ...args: never[]
) => SlotPosition<infer Owner, object>
  ? Owner
  : never;

/** 从位置类取它收到的标准 seats。 */
export type SeatsOf<Position> = Position extends abstract new (
  ...args: never[]
) => SlotPosition<object, infer Seats>
  ? Seats
  : GlobalSeats;

/** 从位置类取它的条目身份（`list` 的 id、`keyed` 的格）；没声明过是 `string`。 */
export type EntriesOfPosition<Position> = Position extends abstract new (
  ...args: never[]
) => SlotPosition<object, object, infer Entries>
  ? Entries
  : string;

/** 座位类（`@Seat` 的参数形状：必须是 `SlotSeat<位置>` 的子类）。 */
export type SlotSeatClass<Position extends SlotClassLike> = abstract new (
  ...args: never[]
) => SlotSeat<Position>;

/**
 * 座位基类：`extends SlotSeat<typeof 位置>` 并实现 `renderSeat`。
 *
 * `renderSeat` 收一份**平铺 props**——上游就是把 owner、标准 seats 与 inject 面撒在同一个对象上，
 * 不拆成两个参数，免得我们替上游决定哪一格是谁的。
 */
/** 座位实例进组件 props 的键（注册项的 inject face 里放这一个键）。 */
const kSeatInstance = Symbol.for("zephyr.slot-seat-instance");

/** 页面路由的座位必须标在 `main` 位置（上游 `SlotMap` 的稳定键；框架层不依赖生成物的位置类）。 */
const PAGE_ROUTE_POSITION_KEY = "main";

/** 一条 `path` 里有没有参数段（`scope` 只在带参数段的地址上有意义）。 */
const PARAM_SEGMENT_IN_PATH = /\{[A-Za-z_][A-Za-z0-9_]*\}/u;

/** 座位里渲染子位置的入口：收**子位置类**（不是字符串键），键到上游的翻译在代理层做。 */
export type RenderSlotOf = <C extends SlotClassLike>(
  child: C,
  owner: OwnerOfSlot<C>,
  opts?: RenderOpts,
) => ReactNode;

/** 座位里渲染 `chain` 子位置的入口：chain 位置不是「直接渲染」，按各条目的 `select` 认领（上游 `renderSlotChain`）。 */
export type RenderSlotChainOf = <C extends SlotClassLike>(
  child: C,
  owner: OwnerOfSlot<C>,
  opts?: ChainRenderOpts,
) => ReactNode;

/** 座位收到的 props：owner + 该位置的标准 seats + 类型安全的 `renderSlot(子位置, …)` 与 `renderSlotChain`。 */
export type SlotSeatProps<Position extends SlotClassLike> = OwnerOfSlot<Position> &
  SeatsOf<Position> & {
    readonly renderSlot: RenderSlotOf;
    readonly renderSlotChain: RenderSlotChainOf;
  };

export abstract class SlotSeat<Position extends SlotClassLike = SlotClassLike>
  implements OnInit, OnDispose
{
  private readonly slotRegistrar = inject(SlotRegistrar);

  private disposeRegistration: (() => void) | undefined;

  private disposeLoaderRegistration: (() => void) | undefined;

  /** `@PageRoute` 登记的撤销（没标 `@PageRoute` 的座位没有）。 */
  private disposePageRoute: (() => void) | undefined;

  /** 按需加载的已解析组件（跟着这个座位实例：同一座位多次渲染不重复请求，卸载随实例一起丢）。 */
  private readonly loaderCache: SeatLoaderCache = {};

  /**
   * 渲染这个座位。
   * @param props - owner props、标准 seats（含作用域那套）与 `renderSlot(子位置, …)`。
   * @returns 渲染结果。
   */
  renderSeat(_props: SlotSeatProps<Position>): ReactNode {
    throw new Error(`[slots] ${this.constructor.name} 既没有 seatComponent 也没有实现 renderSeat`);
  }

  /**
   * 座位直接渲染的**上游组件**（组件按上游 props 形状收参，不经座位包装）；缺省由 {@link renderSeat} 渲染。
   * @returns 组件，或 `undefined`。
   */
  protected seatComponent(): SlotComponent<never> | undefined {
    return undefined;
  }

  /**
   * 按需加载这个座位的组件（与 {@link seatComponent} 二选一）：装配期只挂加载壳，首次渲染才拉这一格。
   *
   * 给了它就不要再给 `seatComponent()`：两边都给在装配期抛。加载中的骨架、失败的错误态与重试
   * 由加载壳给（`seatLoader()` 只负责返回那一份模块）。
   * @returns 组件模块，或 `undefined`（缺省：不走按需加载）。
   */
  protected seatLoader(): Promise<SeatLoaderModule> | undefined {
    return undefined;
  }

  /** @returns 这个座位的字典类（组件 `t` 座位的命名空间）；缺省无。 */
  protected seatLocale(): LocaleDictionaryClass | undefined {
    return undefined;
  }

  /** @returns 这个座位的 store；缺省无。 */
  protected seatStore(): StoreDecl | undefined {
    return undefined;
  }

  /** @returns 这个座位的注入面；缺省无。 */
  protected seatInject(): object | undefined {
    return undefined;
  }

  /**
   * 这个座位的条目要声明的**子位置**表（与 `@Slot` 元数据的 `children` 同形）。
   *
   * 条目自带子位置的注册（`main` 的 `conversation` 键声明 `main.conversation` 那种）用影子座位覆盖
   * 同一格时，靠它把同一份 children 补上：合并进注册项的 children，**只在子位置还没被声明过**时
   * 由本座位声明（上游那一份还在注册表里就不会重复声明，不撞「already declared」）。
   * @returns 子位置表，或 `undefined`（缺省无）。
   */
  protected seatChildren(): Readonly<Record<string, SlotSpec>> | undefined {
    return undefined;
  }

  /**
   * `chain` 位置的认领函数（上游 `register` 的 `select`: 返回非 `null` / 非 `undefined` 即由这一项渲染）。
   *
   * 与 {@link seatEntry} 的 `select` 同一个口径，单独一个钩子是为了让 chain 座位的认领判据住在本子类里
   * （与 `seatLoader` / `seatChildren` 同形）；缺省无。
   * @returns 认领函数，或 `undefined`（缺省无）。
   */
  protected seatSelect(): ((owner: object) => unknown) | undefined {
    return undefined;
  }

  /**
   * 这个座位的条目身份（**实例期**求值：`label` 可能要读注入的字典）。
   *
   * 返回 `undefined` 时用 `@Seat` 的静态 `entry` 选项。
   * @returns 条目身份，或 `undefined`。
   */
  protected seatEntry(): SlotEntryKeys<EntriesOfPosition<Position>> | undefined {
    return undefined;
  }

  /** 装配期把自己注册进 `@Seat` 绑定的位置（位置类 → 上游 key 的翻译在代理层做）。 */
  onInit(): void {
    const declaration = seatDeclarationOf(this.constructor);
    if (declaration === undefined)
      throw new Error(`[slots] ${this.constructor.name} 没有 @Seat 声明，不能作为座位注册`);
    // 位置类元数据的 children + 座位自己 `seatChildren()` 补的那份（影子覆盖同格时用它补子位置）。
    const metaChildren = childrenSpecOf(declaration.position);
    const extraChildren = this.seatChildren();
    const children =
      extraChildren === undefined ? metaChildren : { ...metaChildren, ...extraChildren };
    const seatName = this.constructor.name;
    const parentKey = slotKeyOf(declaration.position);
    const SeatView = (props: Record<string, unknown>): ReactNode => {
      const seat: unknown = Reflect.get(props, kSeatInstance);
      const renderSeat: unknown =
        seat === null || typeof seat !== "object" ? undefined : Reflect.get(seat, "renderSeat");
      if (typeof renderSeat !== "function")
        throw new Error(`[slots] ${seatName} 的 inject face 里没有座位实例`);
      const upstream: unknown = Reflect.get(props, "renderSlot");
      // 父位置只渲染自己在 `@Slot({ children })` 里声明过的子位置：没声明的键上游会在渲染期炸，
      // 这里提前点名（写错位置类时比上游那句「位置空着」好查）。
      const renderSlot: RenderSlotOf = (child, owner, opts) => {
        const childKey = slotKeyOf(child);
        if (!(childKey in children))
          throw new Error(`[slots] ${seatName} 所在的位置 ${parentKey} 没有声明子位置 ${childKey}`);
        if (typeof upstream !== "function")
          throw new Error(`[slots] ${seatName} 的 props 里没有上游的 renderSlot`);
        return Reflect.apply(upstream, props, [childKey, owner, opts]);
      };
      const upstreamChain: unknown = Reflect.get(props, "renderSlotChain");
      // `chain` 位置不是「直接渲染」：按各条目的 `select` 认领（上游 `renderSlotChain`），这里只把位置类
      // 翻成键并点名「父位置没声明这个子位置」。
      const renderSlotChain: RenderSlotChainOf = (child, owner, opts) => {
        const childKey = slotKeyOf(child);
        if (!(childKey in children))
          throw new Error(`[slots] ${seatName} 所在的位置 ${parentKey} 没有声明子位置 ${childKey}`);
        if (typeof upstreamChain !== "function")
          throw new Error(`[slots] ${seatName} 的 props 里没有上游的 renderSlotChain`);
        return Reflect.apply(upstreamChain, props, [childKey, owner, opts]);
      };
      return Reflect.apply(renderSeat, seat, [{ ...props, renderSlot, renderSlotChain }]);
    };
    const component = this.seatComponent();
    const hasLoader = hasSeatLoader(this);
    if (component !== undefined && hasLoader)
      throw new Error(`[slots] ${seatName} 同时给了 seatComponent 与 seatLoader（二选一）`);
    // loader 取成 thunk：装配期**不调** `seatLoader()`（一调就发起请求），首次渲染那一格才真正调。
    const load: SeatLoaderLoad | undefined = hasLoader
      ? () => {
          const pending = this.seatLoader();
          if (pending === undefined)
            throw new Error(`[slots] ${seatName} 重写了 seatLoader 但没有返回 Promise`);
          return pending;
        }
      : undefined;
    const locale = this.seatLocale();
    const store = this.seatStore();
    const injected = this.seatInject();
    const seatChildren = this.seatChildren();
    const entry =
      this.seatEntry() ?? declaration.entry ?? defaultEntryOf(declaration.position, seatName);
    const select = this.seatSelect();
    // `chain` 位置的认领函数并进条目身份里（`SlotEntryKeys.select`），注册时由代理层透传给上游。
    const entrySpec =
      select === undefined ? entry : entry === undefined ? { select } : { ...entry, select };
    this.registerPageRoute(declaration, entry);
    const rendered: SlotComponent<never> =
      component ??
      (load === undefined ? SeatView : seatLoaderShellOf(seatName, load, this.loaderCache));
    this.disposeRegistration = this.slotRegistrar.register(declaration.position, rendered, {
      ...(entrySpec === undefined ? {} : { entry: entrySpec }),
      ...(declaration.priority === undefined ? {} : { priority: declaration.priority }),
      ...(store === undefined ? {} : { store }),
      ...(locale === undefined ? {} : { locale }),
      ...(seatChildren === undefined ? {} : { children: seatChildren }),
      // 注入面两个分支都要带：座位组件（`seatComponent` 给的上游组件）也要吃 `seatInject()` 交的
      // 业务面与 `hooks` 隔间；只有走 `SeatView`（既没给组件也没给 loader）时才多带座位实例
      // （`SeatView` 拿它调 `renderSeat`）。加载壳那一支把 props 原样转给解析出的组件。
      inject: () => ({
        ...(component === undefined && load === undefined ? { [kSeatInstance]: this } : {}),
        ...injected,
      }),
    });
    // 按需加载的登记：加载壳与路由预取共用同一份 loader 与缓存（预取发起后渲染不重复请求）。
    if (load !== undefined) {
      this.disposeLoaderRegistration = this.slotRegistrar.registerSeatLoader({
        positionKey: parentKey,
        entry: entry === undefined ? undefined : (entry.entry ?? entry.id),
        load,
        cache: this.loaderCache,
      });
    }
  }

  onDispose(): void {
    this.disposeRegistration?.();
    this.disposeRegistration = undefined;
    this.disposeLoaderRegistration?.();
    this.disposeLoaderRegistration = undefined;
    this.disposePageRoute?.();
    this.disposePageRoute = undefined;
  }

  /**
   * 页面路由的**装配期登记**：`@PageRoute` 标过的座位把自己的地址模式与 `slots` 关联登记给插槽注册面，
   * 路由行从那张登记表建内存地址表（地址的声明只有这一份真源）。
   *
   * 座位侧当场校验：来源必须是 `main` 位置的座位类、`main` 的条目键来自 `@Seat(MainSlot, { entry })`、
   * `path` 以 `/` 开头或为 `""`、**不支持 `.`**。同 `path` 两条与段级写法由登记处 / 路由行判（也抛）。
   * @param declaration - 这个座位的 `@Seat` 声明。
   */
  private registerPageRoute(
    declaration: SeatDeclaration,
    entry: { readonly entry?: string | undefined } | undefined,
  ): void {
    const page = pageRouteDeclarationOf(this.constructor);
    if (page === undefined) return;
    const seatName = this.constructor.name;
    if (slotKeyOf(declaration.position) !== PAGE_ROUTE_POSITION_KEY)
      throw new Error(
        `[slots] ${seatName} 的 @PageRoute 只能标在 ${PAGE_ROUTE_POSITION_KEY} 位置的座位上`,
      );
    const key = entry?.entry;
    if (key === undefined)
      throw new Error(
        `[slots] ${seatName} 标了 @PageRoute 但没有 ${PAGE_ROUTE_POSITION_KEY} 的条目键`,
      );
    if (page.path !== ROOT_PAGE_PATH && !page.path.startsWith("/"))
      throw new Error(
        `[router] ${seatName} 的 @PageRoute path 必须以 "/" 开头或为 ""（拿到 "${page.path}"）`,
      );
    if (page.path.includes("."))
      throw new Error(`[router] ${seatName} 的 @PageRoute path 不支持 "."（拿到 "${page.path}"）`);
    if (page.scope !== undefined) {
      // `scope` 的取值域由 `pageRouteDeclarationOf` 在读取时校验（非法就抛）；这里只查「有没有参数段」。
      if (!PARAM_SEGMENT_IN_PATH.test(page.path))
        throw new Error(
          `[router] ${seatName} 的 @PageRoute 标了 scope "${page.scope}"，但 path 没有参数段（拿到 "${page.path}"）`,
        );
    }
    this.disposePageRoute = this.slotRegistrar.registerPageRoute({ ...page, key });
  }
}

/**
 * 座位有没有重写 `seatLoader()`——**不调它**：调一次就发一次请求，而装配期不该发请求。
 * @param seat - 座位实例。
 * @returns 重写过为 true。
 */
function hasSeatLoader(seat: object): boolean {
  const inherited: unknown = Reflect.get(SlotSeat.prototype, "seatLoader");
  const own: unknown = Reflect.get(seat, "seatLoader");
  return own !== inherited;
}

/**
 * 座位的缺省条目身份：**按座位类名推导**（不手写 id）。
 *
 * `list` 位置的条目 id、`keyed` 位置的格都取座位类名（座位类名就是条目身份的唯一来源）；
 * `single` 不需要条目身份。要换 id（与别的条目配对、或引用上游已知条目）时写 `@Seat` 的 `entry` 或用生成物常量表。
 * @param position - 目标位置类。
 * @param seatName - 座位类名。
 * @returns 缺省条目身份，或 `undefined`（single 位置）。
 */
function defaultEntryOf(position: SlotClassLike, seatName: string): SlotEntryKeys | undefined {
  const kind = slotMetaOf(position)?.kind;
  if (kind === "list") return { id: seatName };
  if (kind === "keyed") return { entry: seatName };
  return undefined;
}

/** 位置元数据的键（`Symbol.for`：跨包读取靠它，不靠类名）。 */
export const kSlotMeta = Symbol.for("zephyr.slot-position");

/** 一个位置的元数据：`@Slot` 一处声明，运行期从类上读。 */
export interface SlotMeta {
  /** 运行期键（与上游 `SlotMap` 同一个字符串，来自生成物，不设全局类型表）。 */
  readonly key: string;
  /** 基数。 */
  readonly kind: SlotKind;
  /** 数据作用域（上游 SlotMap 的 scope；缺省 `root`）。 */
  readonly scope?: SlotScope | undefined;
  /** 它声明的子位置表（键 → 位置类）。 */
  readonly children?: Readonly<Record<string, SlotClassLike>> | undefined;
  /** 内联位置（占位内容直接铺在父的格子里，不另包一层）。 */
  readonly inline?: true | undefined;
  /** 这个位置的条目身份（`list` 的 id / `keyed` 的格；生成物从上游注册点收集）。 */
  readonly entries?: readonly string[] | undefined;
}

/**
 * 声明「这个类是一个位置」。
 *
 * 键是字符串（生成物里就是上游 `SlotMap` 的键）；不建全局键表——位置类型只在它自己的类上。
 * @param meta - 键、基数、作用域与子位置表。
 * @returns 类装饰器（legacy 形态，与 `@Injectable` 同时可用）。
 */
export function Slot(meta: SlotMeta): (target: SlotClassLike) => void {
  return (target) => {
    Reflect.set(target, kSlotMeta, meta);
  };
}

/**
 * 读一个位置的元数据。
 * @param target - 位置类。
 * @returns 元数据，或 `undefined`（没标 `@Slot`）。
 */
export function slotMetaOf(target: SlotClassLike): SlotMeta | undefined {
  const found: unknown = Reflect.get(target, kSlotMeta);
  return isSlotMeta(found) ? found : undefined;
}

/**
 * 一个**工厂位置**的元数据（上游 `SlotFactoryMap` 的条目：渲染走 `renderFactorySlot`，不是普通位置）。
 */
export interface SlotFactoryMeta {
  /** 工厂键（`SlotFactoryMap` 的键）。 */
  readonly key: string;
  /** 数据作用域（缺省 `root`）。 */
  readonly scope?: SlotScope | undefined;
  /** 内联工厂（占位内容直接铺在父的格子里）。 */
  readonly inline?: true | undefined;
}

/** 工厂位置声明的元数据键。 */
export const kSlotFactoryMeta = Symbol.for("zephyr.slot-factory-meta");

/** 一个工厂位置（`SlotFactoryMap` 的条目）：令牌 + 渲染面，由 `@SlotFactory` 声明。 */
export abstract class SlotFactoryPosition {}

/** 任意工厂位置类（`@SlotFactory` 的参数形状）。 */
export type SlotFactoryClassLike = abstract new (...args: never[]) => SlotFactoryPosition;

/**
 * 声明「这个类是一个工厂位置」。
 * @param meta - 键、作用域与内联标记。
 * @returns 类装饰器。
 */
export function SlotFactory(meta: SlotFactoryMeta): (target: SlotClassLike) => void {
  return (target) => {
    Reflect.set(target, kSlotFactoryMeta, meta);
  };
}

/**
 * 读一个工厂位置的元数据。
 * @param target - 工厂位置类。
 * @returns 元数据，或 `undefined`（没标 `@SlotFactory`）。
 */
export function slotFactoryMetaOf(target: SlotClassLike): SlotFactoryMeta | undefined {
  const found: unknown = Reflect.get(target, kSlotFactoryMeta);
  if (typeof found !== "object" || found === null) return undefined;
  const key: unknown = Reflect.get(found, "key");
  if (typeof key !== "string") return undefined;
  const scope: unknown = Reflect.get(found, "scope");
  const inline: unknown = Reflect.get(found, "inline");
  const scopeName = isSlotScopeName(scope) ? scope : undefined;
  return {
    key,
    ...(scopeName === undefined ? {} : { scope: scopeName }),
    ...(inline === true ? { inline: true as const } : {}),
  };
}

/**
 * 工厂位置类 → 上游 `SlotFactoryMap` 键（代理层唯一的键翻译点）。
 * @param target - 工厂位置类。
 * @returns `SlotFactoryMap` 的键；没标 `@SlotFactory` 时抛错。
 */
export function factoryKeyOf(target: SlotClassLike): string {
  const meta = slotFactoryMetaOf(target);
  if (meta === undefined) throw new TypeError(`[slots] ${target.name} 没有 @SlotFactory 声明`);
  return meta.key;
}

/**
 * 位置类 → 上游 `SlotMap` 键（代理层唯一的键翻译点：注册 / 渲染 / 读数都经它）。
 * @param target - 位置类。
 * @returns `SlotMap` 的键；没标 `@Slot` 时抛错。
 */
export function slotKeyOf(target: SlotClassLike): string {
  const meta = slotMetaOf(target);
  if (meta === undefined) throw new TypeError(`[slots] ${target.name} 没有 @Slot 声明`);
  return meta.key;
}

/**
 * 位置类 → 它的作用域名（`@Slot` 元数据里的 scope，缺省 `root`）。
 * @param target - 位置类。
 * @returns 作用域名。
 */
export function scopeOfPosition(target: SlotClassLike): SlotScope {
  const meta = slotMetaOf(target);
  if (meta === undefined) throw new TypeError(`[slots] ${target.name} 没有 @Slot 声明`);
  return meta.scope ?? "root";
}

/** 装配的作用域表：位置类 → 作用域名（作用域是装配事实，位置类不声明它）。 */
export type SlotScopeTable = ReadonlyMap<SlotClassLike, SlotScope>;

/**
 * 读一个位置在装配里的作用域名。
 * @param table - 装配的 scope 表。
 * @param position - 位置类。
 * @returns 作用域名，没登记就是 `root`。
 */
export function scopeNameOf(table: SlotScopeTable, position: SlotClassLike): SlotScope {
  return table.get(position) ?? "root";
}

/** 一个位置在上游 children 声明里的那一格（父注册时用它，不手写 spec）。 */
export interface SlotSpec {
  /** 基数。 */
  readonly kind: SlotKind;
  /** 数据作用域。 */
  readonly scope: SlotScope;
  /** 用 span 锚点而不是 div 包内联内容。 */
  readonly inline?: true;
}

/**
 * 一个位置的 spec（`kind` 来自 `@Slot`，`scope` 来自装配——位置类不声明作用域）。
 * @param target - 位置类。
 * @param scope - 装配给这个位置的作用域（缺省 `root`）。
 * @returns spec；没标 `@Slot` 时抛错。
 */
export function slotSpecOf(target: SlotClassLike, scope?: SlotScope): SlotSpec {
  const meta = slotMetaOf(target);
  if (meta === undefined)
    throw new TypeError(`[slots] ${target.name} 没有 @Slot 声明，不能作为子位置`);
  return { kind: meta.kind, scope: scope ?? meta.scope ?? "root" };
}

/**
 * 把一个父位置声明的子表翻成上游 children 的 spec 表（注册父位置时用它）。
 * @param parent - 父位置类。
 * @param table - 装配的 scope 表（位置类 → 作用域名）。
 * @returns spec 表；父没声明子位置时是空表。
 */
export function childrenSpecOf(
  parent: SlotClassLike,
  table?: SlotScopeTable,
): Record<string, SlotSpec> {
  const children = slotMetaOf(parent)?.children ?? {};
  return Object.fromEntries(
    Object.entries(children).map(([key, slot]) => [
      key,
      slotSpecOf(slot, table === undefined ? undefined : scopeNameOf(table, slot)),
    ]),
  );
}

/**
 * 值是不是一份位置元数据。
 * @param value - 反射读到的值。
 * @returns 是不是元数据。
 */
function isSlotMeta(value: unknown): value is SlotMeta {
  if (typeof value !== "object" || value === null) return false;
  return (
    typeof Reflect.get(value, "key") === "string" && typeof Reflect.get(value, "kind") === "string"
  );
}

/** 注册进一个位置的组件（运行时那条路；声明式那条路用 `@Seat`）。 */
export type SlotComponent<P extends object> = (props: P) => ReactNode;

/** 按需加载出来的组件模块：组件本身，或带 `default` 的模块命名空间（`import()` 的自然产物）。 */
export type SeatLoaderModule = SlotComponent<never> | { readonly default: SlotComponent<never> };

/** 声明了字典类才有的 `t` 座位（键域从字典类取）。 */
export type LocaleSeat<D> = D extends LocaleDictionaryClass
  ? {
      /**
       * 把字典键翻成当前语言的文案。
       * @param key - 字典里的键。
       * @param params - 模板参数。
       * @returns 当前语言的文案。
       */
      readonly t: TranslateOfDictionary<D>;
    }
  : object;

/** 条目的身份：keyed 的格、list / hoc 的 id 与顺序、chain 的认领函数。 */
export interface SlotEntryKeys<Entries extends string = string> {
  /**
   * keyed 位置的格：已知条目来自生成物的常量表（`XxxEntries`）；业务扩展的条目写自己的字面量。
   * 位置类的 `entries` 联合仍是补全与类型提示的来源。
   */
  readonly entry?: Entries | (string & {}) | undefined;
  /** list / hoc 位置里的条目 id（同上：已知走常量表，扩展写自己的字面量）。 */
  readonly id?: Entries | (string & {}) | undefined;
  /** list 条目的显示名（字符串或取时求值的 thunk；上游 `SlotLabel`）。 */
  readonly label?: string | (() => string) | undefined;
  /** list / hoc 的排序（升序，缺省 0）。 */
  readonly order?: number;
  /** chain 位置的认领函数：返回非 null 即由这一项渲染。 */
  readonly select?: (owner: object) => unknown;
}

/** 注册一个位置时收的选项：业务面、字典、store 与条目身份。 */
export interface RegisterOptions<
  I extends object = object,
  St extends StoreDecl | undefined = undefined,
  D extends LocaleDictionaryClass | undefined = undefined,
  A extends readonly unknown[] = [],
> {
  /** 共享 handle 或独占工厂。 */
  readonly store?: St;
  /**
   * 业务面：返回值原样进组件 props。
   *
   * 参数由作用域给（`session` 作用域的上游会传 `sessionId`，见上游 `InjectParams`）；
   * 根作用域不传参，写 `() => ({...})` 即可。
   */
  readonly inject?: (...args: A) => I;
  /** 字典类：命名空间交给上游条目，键域即组件 `t` 的参数域。 */
  readonly locale?: D;
  /** 条目身份。 */
  readonly entry?: SlotEntryKeys;
  /** 影子优先级（同格内越小越先，缺省 0）。 */
  readonly priority?: number;
  /** 诊断用的注册者标签。 */
  readonly registrant?: string;
  /** list 条目的显示名（字符串或 thunk）。 */
  readonly label?: string | (() => string) | undefined;
  /**
   * 这个注册项的条目要声明的**子位置**表（与 `@Slot` 元数据的 `children` 同形）。
   *
   * 与位置类元数据的 children 合并：合并后**只在子位置还没被声明过**时由本注册项声明（已被别人声明
   * 就跳过，不撞「already declared」）。座位用 {@link SlotSeat.seatChildren} 给这份表。
   */
  readonly children?: Readonly<Record<string, SlotSpec>> | undefined;
}

/** 位置的渲染面（`registrar.positionOf(位置)` 拿到的就是它）：成员与 `SlotPosition` 同形，按位置类收窄 owner。 */
export interface SlotPositionFace<P extends SlotClassLike> {
  render(owner: OwnerOfSlot<P>, opts?: RenderOpts): ReactNode;
  entries(): readonly SlotEntry[];
  declared(): SlotDeclared | undefined;
  version(): number;
  onChange(listener: () => void): () => void;
}

/**
 * 注册面：实现是**代理层**（把位置类翻译成上游 `SlotMap` 的键，再转发给上游 `SlotRegistry`）。
 *
 * 业务只认位置类；键、children spec、kind 选项的摊平都收在代理层的实现里（`SlotRegistrarDefault`）。
 */
@Injectable()
export abstract class SlotRegistrar {
  /**
   * 把一个组件注册进一个位置。
   * @param target - 位置类。
   * @param component - 组件。
   * @param options - store / inject / 字典 / 条目身份 / 优先级。
   * @returns 撤销函数。
   */
  abstract register<
    P extends SlotClassLike,
    I extends object = object,
    St extends StoreDecl | undefined = undefined,
    D extends LocaleDictionaryClass | undefined = undefined,
    A extends readonly unknown[] = [],
  >(
    target: P,
    component: SlotComponent<
      OwnerOfSlot<P> &
        GlobalSeats &
        InjectFace<I> &
        PropsStore<St> &
        LocaleSeat<D> &
        PropsRenderSlots<keyof SlotMap>
    >,
    options?: RegisterOptions<I, St, D, A>,
  ): () => void;

  /**
   * 注册一个工厂位置的定义（上游 `registerFactory`）。
   * @param factory - 工厂位置类。
   * @param component - 工厂组件。
   * @param options - 注入面 / store / 字典类 / 子表透传。
   * @returns 撤销函数。
   */
  abstract registerFactory<
    F extends SlotFactoryClassLike,
    P extends object = object,
    I extends object = object,
  >(factory: F, component: SlotComponent<P>, options?: FactoryRegisterOptions<I>): () => void;

  /**
   * 贡献 root 标准源（上游 `provideRoot`）。
   * @param contribution - 标准源贡献。
   * @returns 撤销函数。
   */
  abstract provideRoot(contribution: RootStandardSourceContribution): () => void;

  /**
   * 登记一个座位的按需加载（加载壳与路由预取共用同一份 loader 与缓存）。
   * @param registration - 这次登记（位置键、条目身份、loader 与缓存）。
   * @returns 撤销函数。
   */
  abstract registerSeatLoader(registration: SeatLoaderRegistration): () => void;

  /**
   * 一个位置当前的按需加载登记（路由层进入页面时按它预取）。
   * @param positionKey - 位置键。
   * @returns 登记清单（没有就是空表）。
   */
  abstract seatLoadersOf(positionKey: string): readonly SeatLoaderRegistration[];

  /**
   * 登记一个座位的页面路由（`@PageRoute` 的地址模式 + `slots` 关联 + 它的 `main` 条目键）。
   * @param registration - 这次登记。
   * @returns 撤销函数。
   * @throws 同一个 `path` 模式已经登记过。
   */
  abstract registerPageRoute(registration: PageRouteRegistration): () => void;

  /**
   * 当前的页面路由登记（路由行装配期按它建内存地址表）。
   * @returns 登记清单（同序于装配）。
   */
  abstract pageRoutesOf(): readonly PageRouteRegistration[];

  /**
   * 订阅页面路由登记的变化（登记 / 撤销）：路由行据此重建地址表（页面座位可能晚于路由行 `onInit`）。
   * @param listener - 变化回调。
   * @returns 退订函数。
   */
  abstract onPageRoutesChanged(listener: () => void): () => void;

  /**
   * 一个位置的渲染面（渲染 / 注册项 / 声明读数 / 版本 / 订阅）：实现代理上游 `SlotRegistry` 的同名读数。
   * @param position - 位置类。
   * @returns 渲染面。
   */
  abstract positionOf<P extends SlotClassLike>(position: P): SlotPositionFace<P>;
}

/** 工厂位置注册时收的选项（工厂不认条目身份；注入面与透传项与上游同名）。 */
export interface FactoryRegisterOptions<I extends object = object> {
  /** 业务面：返回值原样进工厂组件的 props。 */
  readonly inject?: () => I;
  /** 共享 handle 或独占工厂。 */
  readonly store?: unknown;
  /** 字典类（命名空间交给上游 factory 条目）。 */
  readonly locale?: LocaleDictionaryClass;
  /** 工厂声明的子位置 spec 表（透传上游）。 */
  readonly children?: Readonly<Record<string, SlotSpec>>;
  /** 工厂的 slots 出口 spec 表（透传上游）。 */
  readonly slots?: Readonly<Record<string, SlotSpec>>;
}

/** 声明式座位的元数据键（`Symbol.for`：跨包读取靠它，不靠类名）。 */
export const kSeatDeclaration = Symbol.for("zephyr.slot-seat");

/** `@Seat` 的选项。 */
export interface SeatOptions<Position extends SlotClassLike = SlotClassLike> {
  /** 影子优先级：同格内越小越先，缺省 0；同格同优先级再注册由上游抛错。 */
  readonly priority?: number;
  /**
   * 这个座位替换谁（被替换的座位类）。
   *
   * 它**不改运行期**：替换靠 `priority` 的影子机制实现。这一格声明「我顶上的是哪个默认实现」，
   * 供诊断与 `just audit` 判「被替换的座位真的在场」。
   */
  readonly replaces?: SlotClassLike;
  /** 条目身份（值域是这个位置的 `entries` 联合；写错编译期红）。 */
  readonly entry?: SlotEntryKeys<EntriesOfPosition<Position>>;
  /** 诊断用的注册者标签。 */
  readonly registrant?: string;
  /** list 条目的显示名（字符串或 thunk）。 */
  readonly label?: string | (() => string) | undefined;
}

/** 一个座位类的声明（运行期读：位置类 + 选项）。 */
export interface SeatDeclaration<
  Position extends SlotClassLike = SlotClassLike,
> extends SeatOptions<Position> {
  /** 它填进哪个位置。 */
  readonly position: Position;
}

/**
 * 声明「这个类是一个座位」，并绑上它填的位置。
 *
 * 位置既是运行期要的那一格（注册与 scope 都从它取），也在类型上校验座位实现了对应位置：
 * `@Seat(RightbarSlot)` 只能标 `SlotSeat<typeof RightbarSlot>` 的子类。
 * @param position - 目标位置类。
 * @param options - 优先级、替换对象与条目身份。
 * @returns 类装饰器（legacy 形态，与 `@Injectable` 同时可用）。
 */
export function Seat<Position extends SlotClassLike>(
  position: Position,
  options?: SeatOptions<Position>,
): (target: SlotSeatClass<Position>) => void {
  return (target) => {
    const declaration: SeatDeclaration<Position> = { position, ...options };
    Reflect.set(target, kSeatDeclaration, declaration);
    // 座位即一行 provider：装配把它列进清单，`SlotSeat.onInit` 经代理注册。
    Injectable()(target);
  };
}

/**
 * 读一个座位类上的声明。
 * @param target - 座位类。
 * @returns 声明，或 `undefined`（没标 `@Seat`）。
 */
/**
 * 值是不是一份座位声明（位置必须是个类）。
 * @param value - 反射读到的值。
 * @returns 是不是声明。
 */
function isSeatDeclaration(value: unknown): value is SeatDeclaration {
  if (typeof value !== "object" || value === null) return false;
  return typeof Reflect.get(value, "position") === "function";
}

export function seatDeclarationOf(target: object): SeatDeclaration | undefined {
  const found: unknown = Reflect.get(target, kSeatDeclaration);
  return isSeatDeclaration(found) ? found : undefined;
}

/** 工厂座位声明的元数据键。 */
export const kFactorySeatDeclaration = Symbol.for("zephyr.slot-factory-seat");

/** 一个工厂座位类的声明（运行期读：工厂位置类）。 */
export interface FactorySeatDeclaration {
  /** 它填的工厂位置类。 */
  readonly factory: SlotFactoryClassLike;
}

/** 工厂座位类（`@FactorySeat` 的参数形状）。 */
export type FactorySeatClass = abstract new (...args: never[]) => SlotFactorySeat;

/**
 * 声明「这个类是一个工厂座位」：装配期把工厂定义注册进 `@FactorySeat` 绑定的工厂位置。
 * @param factory - 工厂位置类。
 * @returns 类装饰器（legacy 形态，与 `@Injectable` 同时可用）。
 */
export function FactorySeat(factory: SlotFactoryClassLike): (target: FactorySeatClass) => void {
  return (target) => {
    const declaration: FactorySeatDeclaration = { factory };
    Reflect.set(target, kFactorySeatDeclaration, declaration);
    Injectable()(target);
  };
}

/**
 * 读一个工厂座位类上的声明。
 * @param target - 工厂座位类。
 * @returns 声明，或 `undefined`（没标 `@FactorySeat`）。
 */
export function factorySeatDeclarationOf(target: object): FactorySeatDeclaration | undefined {
  const found: unknown = Reflect.get(target, kFactorySeatDeclaration);
  if (typeof found !== "object" || found === null) return undefined;
  const factory: unknown = Reflect.get(found, "factory");
  return isFactoryClassLike(factory) ? { factory } : undefined;
}

/**
 * 值是不是工厂位置类（可构造）。
 * @param value - 反射读到的值。
 * @returns 是则为 true。
 */
function isFactoryClassLike(value: unknown): value is SlotFactoryClassLike {
  return typeof value === "function";
}

/**
 * 工厂座位基类：`extends FactorySeat` 实现 `seatComponent`（上游工厂组件）与可选钩子。
 *
 * 装配期（`onInit`）由代理层调 `SlotRegistrar.registerFactory` 注册，`onDispose` 撤销。
 */
export abstract class SlotFactorySeat implements OnInit, OnDispose {
  private readonly slotRegistrar = inject(SlotRegistrar);

  private disposeRegistration: (() => void) | undefined;

  /**
   * 工厂组件（上游组件，按上游 props 形状收参）。
   * @returns 组件。
   */
  abstract seatComponent(): SlotComponent<never>;

  /**
   * 这个工厂的注入面。
   * @returns 注入面对象，或 `undefined`。
   */
  protected seatInject(): object | undefined {
    return undefined;
  }

  /**
   * 这个工厂的 store。
   * @returns store，或 `undefined`。
   */
  protected seatStore(): StoreDecl | undefined {
    return undefined;
  }

  /**
   * 这个工厂的字典类。
   * @returns 字典类，或 `undefined`。
   */
  protected seatLocale(): LocaleDictionaryClass | undefined {
    return undefined;
  }

  /** 装配期把自己注册进 `@FactorySeat` 绑定的工厂位置。 */
  onInit(): void {
    const declaration = factorySeatDeclarationOf(this.constructor);
    if (declaration === undefined)
      throw new Error(
        `[slots] ${this.constructor.name} 没有 @FactorySeat 声明，不能作为工厂座位注册`,
      );
    const locale = this.seatLocale();
    const store = this.seatStore();
    const injected = this.seatInject();
    this.disposeRegistration = this.slotRegistrar.registerFactory(
      declaration.factory,
      this.seatComponent(),
      {
        ...(store === undefined ? {} : { store }),
        ...(locale === undefined ? {} : { locale }),
        ...(injected === undefined ? {} : { inject: () => injected }),
      },
    );
  }

  onDispose(): void {
    this.disposeRegistration?.();
    this.disposeRegistration = undefined;
  }
}

/** root 标准源声明的元数据键。 */
export const kRootStandard = Symbol.for("zephyr.root-standard");

/** root 标准源类（`@RootStandard` 的参数形状）。 */
export type RootStandardSourceClass = abstract new (...args: never[]) => RootStandardSource;

/**
 * 声明「这个类贡献一条 root 标准源」（`provideRoot`）。
 * @returns 类装饰器（legacy 形态，与 `@Injectable` 同时可用）。
 */
export function RootStandard(): (target: RootStandardSourceClass) => void {
  return (target) => {
    Reflect.set(target, kRootStandard, true);
    Injectable()(target);
  };
}

/**
 * root 标准源基类：`extends RootStandardSource` + `@RootStandard()` 声明一条 `provideRoot` 贡献。
 *
 * 装配期（`onInit`）由代理层调 `SlotRegistrar.provideRoot`，`onDispose` 撤销。
 */
export abstract class RootStandardSource implements OnInit, OnDispose {
  private readonly slotRegistrar = inject(SlotRegistrar);

  private disposeRegistration: (() => void) | undefined;

  /**
   * 这条贡献（props / hooks / keyedHooks）。
   * @returns 标准源贡献。
   */
  abstract contribution(): RootStandardSourceContribution;

  /** 装配期注册这条 root 标准源。 */
  onInit(): void {
    if (Reflect.get(this.constructor, kRootStandard) !== true)
      throw new Error(`[slots] ${this.constructor.name} 没有 @RootStandard 声明`);
    this.disposeRegistration = this.slotRegistrar.provideRoot(this.contribution());
  }

  onDispose(): void {
    this.disposeRegistration?.();
    this.disposeRegistration = undefined;
  }
}
