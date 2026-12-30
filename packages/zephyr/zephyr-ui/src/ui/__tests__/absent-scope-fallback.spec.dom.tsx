/**
 * 判据：**无会话 scope 的 host 读口兜底**（`SlotRendererInstaller` 的包装渲染器）。
 *
 * 为什么需要它：上游 `renderRoot` 无条件包 `<ScopeProvider scope="session-maybe">`，没有 `session` adapter
 * 就抛 `SlotAssemblyError: scope 'session-maybe' rendered without an installed adapter`——不装会话域的最小
 * 装配（`apps/ui-gallery`）真机渲染就炸。现在兜底收在渲染器装的 host 读口上（见 `../slots.provide.ts` 的
 * `withSessionScopeFallback`），装配面不再需要为一个机制前提装行。
 *
 * 三条钉住：
 * 1. 最小装配（`provideUi()`，**不装任何 `session` scope 行**）渲染 root 不抛、壳出内容；
 * 2. **真 adapter 优先**：装真 adapter 后渲染读真绑定（`scopeRevision` 通知照旧），撤销后**回兜底**（不抛）；
 * 3. **兜底不写台账**：未装真 adapter 时 `SlotScopes.scopeOf('session')` 仍是 `undefined`
 *    （`@morlay/dsh-conversation/ui` 的 `SessionScopeContribution` 让位判据读它，不能被兜底占掉）。
 */
import { LayoutDefault } from "../layout.service.ts";
import { provideUi } from "../provide.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { registerAtRuntime } from "../slot-registration.ts";
import { slotsOfCtx } from "./support/ctx-slots.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";
import { bootstrapApplication, without } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";
import { SlotScopes, SlotsClient as Slots, UiRendererClient } from "@morlay/zephyr-ui/contract";

/**
 * 一份最小 scope adapter：`current` 的 binding 带 `key` 与一个 `session` hook。
 * @param key - 会话身份（binding 的 `key`）。
 * @param label - `useSession()` 读到的值（用例据它断言渲染结果）。
 * @returns 装得进 `installScope` 的 adapter。
 */
function sessionAdapter(key: string, label: string): Parameters<Slots["installScope"]>[1] {
  const session = { getSnapshot: () => ({ id: label }), subscribe: () => () => {} };
  // `ctx` 是上游渲染器的会话代际键（`sessionGenerationKeyOf` 用它做 WeakMap key）：这里只要是个稳定对象。
  // `props.probeSession` 会被撒进位置组件的 props（`binding.props` 的语义），用例据它断言读的是哪份绑定。
  const binding = {
    key,
    ctx: { key },
    hooks: { session },
    keyedHooks: {},
    props: { probeSession: label },
  };
  const source = { getSnapshot: () => binding, subscribe: () => () => {} };
  return {
    current: source,
    bindingSource: () => source,
    // `SessionProvider` 座位的语义：有会话就渲染会话体（上游 `renderSessionArea` 同形）。
    renderArea: (owner, props) => (owner.key === undefined ? null : props.children),
  };
}

/**
 * 被断言的那一块：把绑定 `props.probeSession` 渲染成文本（兜底的空绑定没有这一项 → `none`）。
 *
 * 不读 `useSession`：空投影的 `hooks` 是空的，读 strict hook 会抛（那是「没有会话」的合法形态，
 * 不是要测的东西）；`binding.props` 在兜底与真 adapter 上都可读，用来区分「读的是哪份绑定」。
 * @param props - 渲染器给的 runtime props（`binding.props` 撒进来的那一份）。
 * @returns 文本节点。
 */
function Probe(props: { readonly probeSession?: string }): ReactNode {
  return <span data-probe="">{props.probeSession ?? "none"}</span>;
}

/**
 * 根位置的占据者：声明 `probe.area`（session 作用域）并渲染它。
 * @param props - 渲染器给的 runtime props（含 `renderSlot`）。
 * @returns 壳节点。
 */
function Shell(props: { renderSlot?: (name: string) => ReactNode }): ReactNode {
  return <div data-probe-shell="">{props.renderSlot?.("probe.area")}</div>;
}

/**
 * 起一个持有 scope adapter 的行 fiber（撤销 = `dispose()`：`installScope` 的撤销挂在它的 fiber 上）。
 * @param app - 装配结果。
 * @param name - fiber 名（诊断用）。
 * @param adapter - 要装的 session adapter。
 * @returns 持有者 fiber。
 */
function holdScope(
  app: Awaited<ReturnType<typeof bootstrapApplication>>,
  name: string,
  adapter: Parameters<Slots["installScope"]>[1],
): ReturnType<typeof app.ctx.use> {
  return app.ctx.use({
    name,
    apply: (c: object) => {
      slotsOfCtx(c).installScope("session", adapter);
    },
  });
}

describe("无会话 scope 兜底（host 读口）", () => {
  test("最小装配（不装任何 session scope 行）：渲染 root 不抛 SlotAssemblyError、壳出内容、台账仍空", async () => {
    const app = await bootstrapApplication({
      // **没有** `provideAbsentScope()`：这一条要证明的是「不装任何 scope 行也能渲染」。
      providers: [ConfigFormsStub, RemoteStub, ...provideUi(), RootStandardFallback],
      timeoutMs: 20_000,
    });
    try {
      const slots = app.get(Slots);
      expect(slots.entries("root").length).toBeGreaterThan(0);
      // `renderSlot` 返回 React 树；`<ScopeProvider scope="session-maybe">` 在**渲染期**读 host.scope。
      const { container } = render(<>{slots.renderSlot("root", {})}</>);
      // 布局壳真的渲染出来了（不是错误边界，也没有 SlotAssemblyError）。
      expect(container.innerHTML).toContain("data-shell-overlay");
      // 兜底不写台账：会话域兜底行（`SessionScopeContribution`）的让位判据读的就是它。
      expect(app.get(SlotScopes).scopeOf("session")).toBeUndefined();
    } finally {
      await app.dispose();
    }
  }, 60_000);

  test("真 adapter 优先：装入后渲染读真绑定；撤销后回兜底（不抛）；台账跟着真 adapter 走", async () => {
    document.body.innerHTML = '<div id="root"></div>';
    const container = document.getElementById("root");
    if (container === null) throw new Error("夹具缺 #root");
    const app = await bootstrapApplication({
      providers: [...provideUi(without(LayoutDefault)), ConfigFormsStub, RemoteStub],
      timeoutMs: 20_000,
    });
    let unmount: (() => void) | undefined;
    try {
      const slots = app.get(Slots);
      const scopes = app.get(SlotScopes);
      registerAtRuntime(
        slots,
        {
          name: "root",
          id: "probe-shell",
          // `session-maybe`：空投影的语义就是「可能没有会话」；strict `session` 位置在无绑定时由上游自己抛。
          children: { "probe.area": { kind: "single", scope: "session-maybe" } },
        },
        Shell,
      );
      registerAtRuntime(slots, { name: "probe.area" }, Probe);
      /** 读 probe 文本（`none` = 兜底空绑定；`s1` / `s2` = 真 adapter）。 */
      const probeText = (): string => container.querySelector("[data-probe]")?.textContent ?? "";
      // 先渲染：没有真 adapter → 兜底（空绑定）→ 壳在、位置照常渲染出条目、读到的绑定是空的（不抛）。
      unmount = app.get(UiRendererClient).mount(container);
      await vi.waitFor(
        () => {
          expect(probeText(), "兜底时 session-maybe 位置要渲染出条目（空绑定）").toBe("none");
        },
        { timeout: 5_000, interval: 10 },
      );
      expect(container.querySelector("[data-probe-shell]")).toBeTruthy();
      expect(scopes.scopeOf("session")).toBeUndefined();

      // 装真 adapter：`scopeRevision` 通知 → `ScopeProvider` 重渲染 → 读到真绑定（不拆树）。
      const holder = holdScope(app, "probe:scope-s1", sessionAdapter("s1", "s1"));
      await holder;
      await vi.waitFor(
        () => {
          expect(probeText(), "真 adapter 装上后要读真绑定").toBe("s1");
        },
        { timeout: 5_000, interval: 10 },
      );
      expect(scopes.scopeOf("session")).toBeDefined();

      // 撤销真 adapter：回兜底（读到空绑定、壳还在、**不抛** `SlotAssemblyError`）。
      await holder.dispose();
      await vi.waitFor(
        () => {
          expect(probeText(), "撤销真 adapter 后要回兜底").toBe("none");
        },
        { timeout: 5_000, interval: 10 },
      );
      expect(container.querySelector("[data-probe-shell]")).toBeTruthy();
      expect(scopes.scopeOf("session")).toBeUndefined();

      // 再装另一个真 adapter：通知照旧生效。
      const next = holdScope(app, "probe:scope-s2", sessionAdapter("s2", "s2"));
      await next;
      await vi.waitFor(
        () => {
          expect(probeText()).toBe("s2");
        },
        { timeout: 5_000, interval: 10 },
      );
    } finally {
      unmount?.();
      await app.dispose();
    }
  }, 60_000);
});
