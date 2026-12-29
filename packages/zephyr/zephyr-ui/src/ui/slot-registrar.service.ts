// 新插槽机制的**代理层**：业务只认位置类（生成物），这里把它翻成上游 `SlotRegistry` 的键与形状。
//
// 上游 `Slots` 仍是运行期宿主（dsh-plugin / dsh-bundle 形态要它），位置类只是本仓这一侧的类型安全映射：
//   - 键：`slotKeyOf(位置)`（`@Slot` 元数据，按 `SlotSpecMap` 校验）；上游的 `register/spec/entries` 收它；
//   - children：`childrenSpecOf(位置)`（位置元数据的 kind/scope 翻成上游 children spec）；
//   - 条目身份 `entry` → 上游 kind options（keyed 的 `key`、list/hoc 的 `id`/`order`、chain 的 `select`）；
//   - 读数：位置类的 `entries/declared/version/onChange` → `entries/entriesOfSlot/spec/getVersion/subscribe`。
//
// 渲染只走上游给的面：ctx 级 `renderSlot` 只渲染 `root`；子位置在组件里用 `props.renderSlot(子位置, …)`
// （座位包装组件把上游的 `props.renderSlot` 包成收位置类的版本，见 `SlotSeat.onInit`）。
import type {
  PropsRenderSlots,
  PropsStore,
  SlotMap,
  StoredEntry,
  StoreDecl,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import { inject, Injectable } from "@morlay/zephyr";
import {
  childrenSpecOf,
  localeNamespaceOf,
  slotFactoryMetaOf,
  slotKeyOf,
  SlotRegistrar,
  SlotsClient as Slots,
  type FactoryRegisterOptions,
  type GlobalSeats,
  type InjectFace,
  type LocaleDictionaryClass,
  type LocaleSeat,
  type SlotSpec,
  type OwnerOfSlot,
  type RegisterOptions,
  type RenderOpts,
  type RootStandardSourceContribution,
  type SlotClassLike,
  type SlotComponent,
  type SlotDeclared,
  type SlotEntry,
  type SeatLoaderRegistration,
  type PageRouteRegistration,
  type SlotFactoryClassLike,
  type SlotPositionFace,
} from "@morlay/zephyr-ui/contract";
import {
  registerAtRuntime,
  registerFactoryAtRuntime,
  type SlotsRuntimeFace,
} from "./slot-registration.ts";

/**
 * 字典类 → 上游命名空间名（代理层的翻译点；没标 `@LocaleNamespace` 就抛错）。
 * @param dictionary - 字典类。
 * @returns 上游 locale 命名空间名。
 */
function localeNsOf(dictionary: LocaleDictionaryClass): string {
  const meta = localeNamespaceOf(dictionary);
  if (meta === undefined)
    throw new TypeError(`[locale] ${dictionary.name} 没有 @LocaleNamespace 声明`);
  return meta.ns;
}

/**
 * 上游一条注册项 → 我们的读面（`entry` 取 keyed 的格或 list 的 id；`active` 看它是不是这一格的赢家）。
 * @param stored - 上游条目。
 * @param winners - 这一格真正渲染的那些条目。
 * @returns 读面。
 */
function entryOf(stored: StoredEntry, winners: ReadonlySet<StoredEntry>): SlotEntry {
  const entry = stored.options.key ?? stored.options.id;
  return {
    ...(stored.registrant === undefined ? {} : { registrant: stored.registrant }),
    ...(entry === undefined ? {} : { entry }),
    ...(stored.options.order === undefined ? {} : { order: stored.options.order }),
    priority: stored.options.priority ?? 0,
    active: winners.has(stored),
  };
}

/**
 * `SlotRegistrar` 的实现：把位置类的注册翻成上游 `slots.register`。
 */
@Injectable()
export class SlotRegistrarDefault extends SlotRegistrar {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  /** 按需加载的登记：位置键 → 那个位置上带 loader 的座位（装配行生命周期，卸载即清）。 */
  private readonly seatLoaders = new Map<string, Set<SeatLoaderRegistration>>();

  /** 页面路由的登记（`@PageRoute` 的地址模式 + `slots` 关联 + `main` 条目键），按装配序。 */
  private readonly pageRoutes: PageRouteRegistration[] = [];

  /** 页面路由登记的订阅者（路由行：表可能晚于它的 `onInit` 才建全）。 */
  private readonly pageRouteListeners = new Set<() => void>();

  override register<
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
  ): () => void {
    const key = slotKeyOf(target);
    // 位置类元数据的 children + 注册项自己给的 children（座位 `seatChildren()` 交的那份）：合并。
    const baseChildren = childrenSpecOf(target);
    const children =
      options?.children === undefined ? baseChildren : { ...baseChildren, ...options.children };
    const childKeys = Object.keys(children);
    const entry = options?.entry;
    // 位置由父注册项的 children 声明（可能晚于本行）：等声明出现再注册，父条目撤掉时随它撤。
    return this.slots.inject(key, () => {
      // 已声明的子位置不能在上游 `register` 的 `children` 里重声明（上游抛 already declared）；
      // 但渲染器只在 `entry.children !== undefined` 时给 `kit.renderSlot` / `renderSlotChain`——
      // 影子覆盖（子位置已由上游那一条声明）也要拿到渲染入口，否则座位里 `renderSlot is not a function`。
      // 所以：注册时只带「还没声明的」子位置（那份由本条目声明），注册成功后把「已声明的」补进这条
      // entry 的 `children`（授权面，不重声明）。判据放在回调里（执行时才算）：两个座位在父声明出现前
      // 都同步算出「还没声明」会撞 already declared。
      const pending: Record<string, SlotSpec> = {};
      const granted: Record<string, SlotSpec> = {};
      for (const childKey of childKeys) {
        const spec = children[childKey];
        if (spec === undefined) continue;
        if (this.slots.spec(childKey) === undefined) pending[childKey] = spec;
        else granted[childKey] = spec;
      }
      // 注册前的那一份：注册后用差集定位「刚注册的那条」（同基类的座位组件相同，按组件找会认错）。
      const before = new Set(this.slots.entries(key));
      const dispose = registerAtRuntime(
        this.slots,
        {
          name: key,
          ...(childKeys.length === 0 ? {} : { children: pending }),
          ...(entry?.entry === undefined ? {} : { key: entry.entry }),
          ...(entry?.id === undefined ? {} : { id: entry.id }),
          ...(entry?.order === undefined ? {} : { order: entry.order }),
          ...(entry?.select === undefined ? {} : { select: entry.select }),
          ...(entry?.label === undefined ? {} : { label: entry.label }),
          ...(options?.priority === undefined ? {} : { priority: options.priority }),
          ...(options?.store === undefined ? {} : { store: options.store }),
          ...(options?.inject === undefined ? {} : { inject: options.inject }),
          ...(options?.registrant === undefined ? {} : { registrant: options.registrant }),
          // 字典类 → 上游命名空间名：字典本体由 `LocaleRegistrar.register` 装，这里只交名字。
          ...(options?.locale === undefined ? {} : { locale: localeNsOf(options.locale) }),
        },
        component,
      );
      if (Object.keys(granted).length > 0) {
        // 刚注册的那一条：同一个组件引用（同位置里组件相同的只有它）。
        const stored = this.slots.entries(key).find((item) => !before.has(item));
        const existing = stored?.children;
        if (stored !== undefined)
          Reflect.set(
            stored,
            "children",
            existing === undefined ? granted : { ...existing, ...granted },
          );
      }
      return dispose;
    });
  }

  override registerFactory<
    F extends SlotFactoryClassLike,
    P extends object = object,
    I extends object = object,
  >(factory: F, component: SlotComponent<P>, options?: FactoryRegisterOptions<I>): () => void {
    const meta = slotFactoryMetaOf(factory);
    if (meta === undefined) throw new TypeError(`[slots] ${factory.name} 没有 @SlotFactory 声明`);
    const scope = meta.scope ?? "root";
    // 工厂定义是全局的，没有父声明可等（上游 `registerFactory` 直接挂）。
    return registerFactoryAtRuntime(
      this.slots,
      {
        name: meta.key,
        scope,
        ...(meta.inline === true ? { inline: true } : {}),
        ...(options?.inject === undefined ? {} : { inject: options.inject }),
        ...(options?.store === undefined ? {} : { store: options.store }),
        ...(options?.locale === undefined ? {} : { locale: localeNsOf(options.locale) }),
        ...(options?.children === undefined ? {} : { children: options.children }),
        ...(options?.slots === undefined ? {} : { slots: options.slots }),
      },
      component,
    );
  }

  override provideRoot(contribution: RootStandardSourceContribution): () => void {
    return this.slots.provideRoot(contribution);
  }

  override registerSeatLoader(registration: SeatLoaderRegistration): () => void {
    const set = this.seatLoaders.get(registration.positionKey) ?? new Set<SeatLoaderRegistration>();
    set.add(registration);
    this.seatLoaders.set(registration.positionKey, set);
    return () => {
      set.delete(registration);
    };
  }

  override seatLoadersOf(positionKey: string): readonly SeatLoaderRegistration[] {
    return [...(this.seatLoaders.get(positionKey) ?? [])];
  }

  override registerPageRoute(registration: PageRouteRegistration): () => void {
    const clash = this.pageRoutes.find((existing) => existing.path === registration.path);
    if (clash !== undefined)
      throw new Error(
        `[router] 同一个 path 只能有一条 @PageRoute（"${registration.path}"：${clash.key} 与 ${registration.key}）`,
      );
    this.pageRoutes.push(registration);
    this.notifyPageRoutes();
    return () => {
      const index = this.pageRoutes.indexOf(registration);
      if (index < 0) return;
      this.pageRoutes.splice(index, 1);
      this.notifyPageRoutes();
    };
  }

  override pageRoutesOf(): readonly PageRouteRegistration[] {
    return [...this.pageRoutes];
  }

  override onPageRoutesChanged(listener: () => void): () => void {
    this.pageRouteListeners.add(listener);
    return () => {
      this.pageRouteListeners.delete(listener);
    };
  }

  /** 页面路由登记变了（新增 / 撤销）：逐个通知订阅者（路由行据此重建地址表）。 */
  private notifyPageRoutes(): void {
    for (const listener of this.pageRouteListeners) listener();
  }

  override positionOf<P extends SlotClassLike>(position: P): SlotPositionFace<P> {
    const key = slotKeyOf(position);
    const slots = this.slots;
    return {
      render: (owner: OwnerOfSlot<P>, _opts?: RenderOpts) => {
        if (key !== "root")
          throw new Error(
            `[slots] 位置 ${key} 只能在组件里用 renderSlot(子位置, …) 渲染（上游 ctx 级 renderSlot 只渲染 root）`,
          );
        return slots.renderSlot("root", owner);
      },
      entries: (): readonly SlotEntry[] => {
        const winners: ReadonlySet<StoredEntry> = new Set(slots.entriesOfSlot(key));
        return slots.entries(key).map((stored) => entryOf(stored, winners));
      },
      declared: (): SlotDeclared | undefined => {
        const spec = slots.spec(key);
        if (spec === undefined) return undefined;
        return {
          kind: spec.kind,
          scope: spec.scope,
          children: Object.keys(childrenSpecOf(position)),
        };
      },
      version: (): number => slots.getVersion(key),
      onChange: (listener: () => void): (() => void) => slots.subscribe(key, listener),
    };
  }
}
