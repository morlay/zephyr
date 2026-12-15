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
  type OwnerOfSlot,
  type RegisterOptions,
  type RenderOpts,
  type RootStandardSourceContribution,
  type SlotClassLike,
  type SlotComponent,
  type SlotDeclared,
  type SlotEntry,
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
    const children = childrenSpecOf(target);
    const childKeys = Object.keys(children);
    const entry = options?.entry;
    // 位置由父注册项的 children 声明（可能晚于本行）：等声明出现再注册，父条目撤掉时随它撤。
    // **children 只由第一个声明者声明**，判据要放在回调里（执行时才算）：两个座位在父声明出现前
    // 都同步算出「还没声明」的话，回调里都会带 children → 上游抛 already declared。
    return this.slots.inject(key, () => {
      const declaresChildren =
        childKeys.length > 0 &&
        childKeys.every((childKey) => this.slots.spec(childKey) === undefined);
      return registerAtRuntime(
        this.slots,
        {
          name: key,
          ...(declaresChildren ? { children } : {}),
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
