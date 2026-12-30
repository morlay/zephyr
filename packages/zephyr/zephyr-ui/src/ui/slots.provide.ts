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
import type { ReactNode } from "react";
import { SlotRegistry } from "@deepseek-ai/dsh-client-ui-renderer/client";
import type {
  SlotRenderer,
  SlotRendererHost,
  SlotScopeAdapter,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import { isObjectLike, propertyOf, SESSION_SCOPE_NAME } from "@morlay/zephyr-ui/contract";
import { ABSENT_SCOPE_ADAPTER } from "./absent-scope.ts";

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

/** `SlotLedger` 的实现：声明查上游 `spec`（同一份事实，不另建台账）。 */
@Injectable()
export class SlotLedgerDefault extends SlotLedger {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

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
 * 给上游渲染器补一层 **`session` / `session-maybe` 的 host 读口兜底**（无会话绑定 + 空 area）。
 *
 * 为什么不 fork 上游 `renderRoot`：它里面的 `RootOutlet` 是 `scoped-slots.tsx` 的私有件（未导出，
 * 又依赖同文件一堆私有件）——自写等于 fork 上游 client 包（红线：不 fork 上游，改行为用适配行接管）。
 *
 * 解耦点在**我们装的这一份渲染器**：`renderRoot(host, ownerProps)` 的 `host` 是 `SlotRendererHost`，
 * `ScopeProvider` 读 adapter 走 `host.scope('session-maybe')`。所以包一层 `SlotRenderer`，只在
 * `renderRoot` 里把 `host.scope` 兜底：
 * - 已装的 adapter 原样返回（真 `ui-session` 行、`SessionScopeContribution` 兜底行照旧生效）；
 * - `host.scope(name) === undefined` 且 name 是 `session` / `session-maybe` 时返回稳定单例的
 *   {@link ABSENT_SCOPE_ADAPTER}（**不写 `SlotScopes` 台账**：它不是「谁装过的 adapter」）；
 * - 其它 scope 原样透传。
 *
 * host 用 **Proxy**（只拦 `scope` 这一个读口，其余 `Reflect.get` 转发）：`locale` 是 **live getter**
 * （HMR 会换 locale face，`registry.ts` 的 `hostFace()` 注释写明），`{ ...host }` 那种展开会把它冻结成值。
 *
 * 真 adapter 装入 / 撤销时 `scopeRevision` 通知照旧 → `ScopeProvider` 重渲染重读 `host.scope`：
 * 拿到真 adapter，或回兜底（不再抛 `SlotAssemblyError`）。
 * @param renderer - 上游渲染器（`createSlotRenderer()`）。
 * @returns 包好的渲染器。
 */
function withSessionScopeFallback(renderer: SlotRenderer): SlotRenderer {
  return {
    renderRoot(host: SlotRendererHost, ownerProps: object): ReactNode {
      const guarded = new Proxy(host, {
        get(target, property, receiver): unknown {
          if (property === "scope") {
            return (scope: Parameters<SlotRendererHost["scope"]>[0]) => {
              const installed = target.scope(scope);
              if (installed !== undefined) return installed;
              return scope === SESSION_SCOPE_NAME || scope === "session-maybe"
                ? ABSENT_SCOPE_ADAPTER
                : undefined;
            };
          }
          return Reflect.get(target, property, receiver);
        },
      });
      return renderer.renderRoot(guarded, ownerProps);
    },
  };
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
    // 用上游 `SlotRenderer`（keyed 的 `entryKey`、`session`/`session-maybe` 的 scope kit、factory 渲染、
    // locale 的 `t` 都由它给），外面包一层无会话 scope 的 host 读口兜底（见 `withSessionScopeFallback`）。
    this.slots.install(withSessionScopeFallback(createSlotRenderer()));
  }
}
