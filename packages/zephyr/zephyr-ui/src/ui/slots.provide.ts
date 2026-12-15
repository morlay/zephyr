// 渲染面的**装配行**：`slots` 本体 + 两个适配面（`SlotLedger` / `SlotScopes`）+ 渲染器安装。
//
// 三个额外行都是**适配层**（红线④）：上游 `SlotRegistry` 的服务面上没有它们，所以它们独立成
// `@Injectable`、由这一侧的装配提供实现。dsh 形态下不装本清单，它们自然不存在——消费方一律
// `inject.optional`。
import { createSlotRenderer } from "@deepseek-ai/dsh-client-ui-renderer/src/client/scoped-slots.tsx";
import { Injectable, inject, type OnInit } from "@morlay/zephyr";
import { SlotLedger } from "@morlay/zephyr-ui/contract";
import { SlotsClient as Slots } from "@morlay/zephyr-ui/contract";
import type { SlotsRuntimeFace } from "./slot-registration.ts";
import { SlotScopes } from "@morlay/zephyr-ui/contract";
import { SlotRegistry } from "@deepseek-ai/dsh-client-ui-renderer/client";
import type { SlotScopeAdapter } from "@deepseek-ai/dsh-client-ui-slots/client";
import { isObjectLike, propertyOf } from "@morlay/zephyr-ui/contract";

/** 作用域名（上游 `installScope` 的参数类型）。 */
type SlotScopeName = Parameters<SlotRegistry["installScope"]>[0];

/** 本层要从上游 `Service` 的 `ctx` 上取的那一面：只有 `effect`。 */
interface LedgerContext {
  effect(callback: () => () => void, label: string): unknown;
}

/**
 * 值的形状判据：带 `effect` 的 ctx 面。
 * @param value - 反射读到的值。
 * @returns 是不是可用的 ctx。
 */
function isLedgerContext(value: unknown): value is LedgerContext {
  return isObjectLike(value) && typeof Reflect.get(value, "effect") === "function";
}

/**
 * 上游 `Service` 的 `protected ctx` 在我们这份 program 的类型面上读不到，所以按结构收窄一次。
 * @param service - 接管层的实例。
 * @returns 它的 ctx。
 */
function ledgerContextOf(service: object): LedgerContext {
  const ctx = propertyOf(service, "ctx");
  if (!isLedgerContext(ctx))
    throw new TypeError(
      `[slots] ${service.constructor.name} 上没有可用的 ctx.effect（台账挂不上撤销）`,
    );
  return ctx;
}

/**
 * 上游 `SlotRegistry` 的接管层：安装语义全部 `super`，只多一笔「装过哪些 scope adapter」的台账。
 *
 * 为什么需要它：adapter 表是上游 `private _scopes`，服务面上没有读口，`installScope` 是唯一观察点
 * （别人装的 adapter 只能在这里看到）。台账只服务 `SlotScopes`（读 / 订阅），dsh 形态下不存在。
 */
export class SlotsWithScopeLedger extends SlotRegistry {
  /** 经 {@link installScope} 装过的 adapter（`session-maybe` 与 `session` 指同一份）。 */
  private readonly adapters = new Map<string, SlotScopeAdapter>();

  private readonly listeners = new Map<string, Set<() => void>>();

  /**
   * 装 adapter，并记一笔台账（装、撤各一次，撤时通知）。
   * @param scope - 作用域名。
   * @param adapter - 该作用域绑定的适配面。
   */
  override installScope(scope: SlotScopeName, adapter: SlotScopeAdapter): void {
    super.installScope(scope, adapter);
    ledgerContextOf(this).effect(
      () => {
        this.adapters.set(scope, adapter);
        this.notify(scope);
        return () => {
          if (this.adapters.get(scope) !== adapter) return;
          this.adapters.delete(scope);
          this.notify(scope);
        };
      },
      `slots.installScope(${JSON.stringify(scope)}): 台账`,
    );
  }

  /**
   * 读装过的 adapter（`session-maybe` 与 `session` 解析同一个）。
   * @param name - 作用域名。
   * @returns adapter，或 `undefined`。
   */
  scopeOf(name: string): SlotScopeAdapter | undefined {
    return this.adapters.get(normalizeScope(name));
  }

  /**
   * 订阅某个作用域的 adapter 变化（装 / 撤 / 替换）。
   * @param scope - 作用域名。
   * @param listener - 变化回调。
   * @returns 退订函数。
   */
  onScopeChange(scope: string, listener: () => void): () => void {
    const name = normalizeScope(scope);
    const set = this.listeners.get(name) ?? new Set<() => void>();
    set.add(listener);
    this.listeners.set(name, set);
    return () => {
      set.delete(listener);
    };
  }

  private notify(scope: string): void {
    for (const listener of Array.from(this.listeners.get(normalizeScope(scope)) ?? [])) listener();
  }
}

/**
 * `session-maybe` 与 `session` 指同一个 adapter（上游约定）。
 * @param name - 作用域名。
 * @returns 归一后的作用域名。
 */
function normalizeScope(name: string): string {
  return name === "session-maybe" ? "session" : name;
}

/** `SlotLedger` 的实现：台账就是 `SlotsDefault` 里那张 `seenKeys`（同一份事实，只有一个 owner）。 */
@Injectable()
export class SlotLedgerDefault extends SlotLedger {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  /** 经 **L2**（`@Slot` / `@SlotView` / `SlotViews.install`）注册过的位置 key。 */
  private readonly registered = new Set<string>();

  /** L2 注册时登记一笔（它不是契约成员：只有我们这层的装配点会调）。 */
  seen(key: string): void {
    this.registered.add(key);
  }

  keys(): readonly string[] {
    return [...this.registered].sort((a, b) => a.localeCompare(b));
  }

  declared(name: string): boolean {
    // 声明查上游 `spec`（同一份事实，不另建台账）。
    return this.slots.spec(name) !== undefined;
  }
}

/**
 * `SlotScopes` 的实现（适配层）：{@link SlotsWithScopeLedger} 那张台账的投影。
 *
 * 台账的写入口只有一处（`SlotsRegistry.installScope`），所以这里不再有 `record`：两份写入口迟早分叉。
 */
@Injectable()
export class SlotScopesDefault extends SlotScopes implements OnInit {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  /** 台账本体（`onInit` 时定下来；装配期拿到的就是 `slots` 服务自己）。 */
  private registry!: SlotsWithScopeLedger;

  /**
   * 认形态：本契约与台账实现只在「`slots` 是我们这条接管（`SlotsWithScopeLedger`）」的装配里存在。
   *
   * 反过来（装了 `SlotScopesDefault` 却没装 `SlotsDefault`）是装配错：退化成空台账的后果是
   * 「右栏空着、控制台干净」——查八轮的那个症状，所以这里 fail loud。
   */
  onInit(): void {
    if (!(this.slots instanceof SlotsWithScopeLedger))
      throw new Error(
        `slotScopes 的 slots 不是 ${SlotsWithScopeLedger.name}（拿到 ${this.slots?.constructor?.name}）：` +
          "这一面只在 `provideUi()` 的清单里有台账，单独装 SlotScopesDefault 会让它恒空（行清单在 `provide.ts` 的 `provideUi`）",
      );
    this.registry = this.slots;
  }

  scopeOf(name: string): SlotScopeAdapter | undefined {
    return this.registry.scopeOf(name);
  }

  onScopeChange(scope: string, listener: () => void): () => void {
    return this.registry.onScopeChange(scope, listener);
  }
}

/**
 * 装渲染器（一次，boot-once）。
 *
 * 为什么是独立一行而不是 `SlotsDefault.onInit` 里：上游 `ui-renderer` 行自己在 `apply` 里
 * `slots.install(createSlotRenderer())`——渲染器由**装配**决定装哪一份，不是 L1 的职责。
 * 我们这份装配要装我们的那一次，就显式列一行。
 */
@Injectable()
export class SlotRendererInstaller implements OnInit {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  onInit(): void {
    // 用上游 `SlotRenderer`：keyed 位置的 `entryKey`、`session`/`session-maybe` 的 scope kit、
    // factory 渲染、locale 的 `t` 它都实现了；自写那份一直在补这些漏。
    this.slots.install(createSlotRenderer());
  }
}
