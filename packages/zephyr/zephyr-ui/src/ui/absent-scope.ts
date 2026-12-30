// 空 scope 投影的**唯一实现**（`session` / `session-maybe`）：无会话绑定 + 空 area。
//
// 用途两处：
// 1. `SlotRendererInstaller` 装的**包装渲染器**：`renderRoot` 的 host 读口在
//    `host.scope('session' | 'session-maybe')` 返回 `undefined` 时用它兜底（见 `slots.provide.ts` 的
//    `withSessionScopeFallback`）；
// 2. 测试夹具（`src/testing/absent-scope.ts` 的 `AbsentScope` / `provideAbsentScope`）：显式给最小装配装一份。
//
// 为什么兜底收在渲染器安装处、而不是「让每个不装会话域的装配都装一枚空 adapter 行」：上游 `renderRoot`
// 无条件包 `<ScopeProvider scope="session-maybe">`，没有 adapter 就抛 `SlotAssemblyError`；把这条
// **机制的前提**收在装渲染器的地方，装配面就不用为它写行（app 只交清单，不记机制的仪式）。
//
// **兜底不写台账**（`SlotScopes`）：它不是「谁装过的 adapter」，所以
// `@morlay/dsh-conversation/ui` 的 `SessionScopeContribution` 让位判据（读 `SlotScopes.scopeOf('session')`）
// 一字不变；真 adapter（`ui-session` 行）装入 / 撤销时 `scopeRevision` 通知照旧，`ScopeProvider`
// 重渲染就会拿到真 adapter（或回兜底）。
import type {
  SlotScopeAdapter,
  StandardSourceBinding,
} from "@deepseek-ai/dsh-client-ui-slots/client";

/**
 * 空绑定的 scope adapter（`key: undefined` + 空 hooks/props；area 渲染为空）。
 *
 * `renderArea` 必须给：上游 `scopeAreaProvider` 在 `adapter.renderArea === undefined` 时直接抛
 * `SlotAssemblyError("scope 'session' adapter does not provide its area renderer")`；
 * 「没有会话」的 area 语义就是什么都不渲染。
 * @returns 空投影 adapter。
 */
export function absentScopeAdapter(): SlotScopeAdapter {
  const binding: StandardSourceBinding = { key: undefined, hooks: {}, keyedHooks: {}, props: {} };
  const source = { getSnapshot: () => binding, subscribe: () => () => {} };
  return {
    current: source,
    bindingSource: () => source,
    renderArea: () => null,
  };
}

/** 兜底用的**稳定单例**：同一份 adapter 反复读不换引用（`ScopeProvider` 的 uSES 订阅不抖）。 */
export const ABSENT_SCOPE_ADAPTER: SlotScopeAdapter = absentScopeAdapter();
