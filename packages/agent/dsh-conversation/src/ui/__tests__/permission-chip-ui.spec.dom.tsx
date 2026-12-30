// **权限 chip 的 UI 闭环（真实现）**：渲染上游 `PermissionSelect`，数据面用我们真正的
// `SessionControllerDefault` —— `useProjection` 就是 `binding().session.projections.faceOf('permissions')`，
// `select` 就是 `binding().session.command('/permission <preset>')`。
//
// 只有一处替身：wire（`SessionRemote` 与 `CommandRunner`）。它们承载"宿主"的状态，形状与真宿主一致：
//   - `session/list` 的行带 `projections.values.permissions = { currentValue }`；
//   - `/permission <preset>` 成功后宿主的 `permissions` 投影变成新值，下一次 `session/list` 读得到。
//
// 这样断言链是：点确认 → 真 `command()` → 真 `refresh()` → 真 `faceOf` 读到新值 → React 重渲染 → 文案变。
// 替身与真实现的差异被压到"wire 上两个方法的返回值形状"，而它们各有 node 环境的 spec 钉着
// （`permission-chip.spec` 走真宿主、`sessions-binding.spec` 钉 `command` 的语义）。
import { PermissionSelect } from "@deepseek-ai/dsh-client-ui-permission-presets/src/client/PermissionSelect.tsx";
import type { PermissionSelectInjected } from "@deepseek-ai/dsh-client-ui-permission-presets/src/client/PermissionSelect.tsx";
import type { PermissionCatalogState } from "@deepseek-ai/dsh-client-ui-permission-presets/src/client/catalog.ts";
import {
  displayPermissionPreset,
  type PermissionPresetLabelKey,
} from "@deepseek-ai/dsh-client-ui-permission-presets/src/client/presentation.ts";
import type { PermissionModeMap } from "@deepseek-ai/dsh-client-ui-permission-presets/src/client/registry.ts";
import {
  accessZh,
  PERMISSION_ACCESS_NS,
} from "@deepseek-ai/dsh-client-ui-permission-presets/src/client/locales.ts";
import { type CommandExecution } from "@deepseek-ai/dsh-commands/types";
import { CommandId } from "@deepseek-ai/dsh-commands/src/brand.ts";
import { CommandRunner } from "@morlay/dsh-command/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { SessionController } from "@morlay/dsh-conversation/ui";
import { provideSessionsStore } from "../sessions.provide.ts";
import { bootstrapApplication, configure, Injectable, without, type App } from "@morlay/zephyr";
import {
  ClientConnectionDefault,
  ConfigFormsInMemory,
  provideClientConnection,
  provideClientRemote,
  provideClientRemoteGroups,
} from "@morlay/zephyr-app/ui";
import { act, fireEvent, screen } from "@testing-library/react";
import { createElement, useSyncExternalStore, type ReactNode } from "react";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { onTestFinished, vi } from "vitest";
import { MockHost, MockHostTransport, emptyStream } from "@morlay/zephyr-app/testing";
import type {
  ScopedStandardSourceBinding,
  SlotScopeAdapter,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import type { Context as CordisContext } from "@deepseek-ai/cordis";
import type {
  PropsRenderSlots,
  SessionProviderComponent,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import { LayoutDefault, provideUi } from "@morlay/zephyr-ui/ui";
import { Locale, Slots, UiRendererClient } from "@morlay/zephyr-ui/contract";

const SESSION_ID = "s-ui";

/**
 * `session` 作用域的最小 adapter：绑定里带**真的** `useProjection`（读 `binding().session.projections`）
 * 与作用域的 `ctx`（渲染器按它给「每个会话一代」算代际 key），`renderArea` 原样放行。
 * 真装配里这一份由上游 `ui-session` 行装，读的是同一个投影面。
 * @param ctx - 作用域的 cordis ctx（本 spec 用装配根那颗）。
 * @param useProjection - 投影 hook（`SessionStandardProps.useProjection`）。
 * @returns 一份 adapter。
 */
function sessionAdapterOf(
  ctx: CordisContext,
  useProjection: (key: string, selector?: (value: unknown) => unknown) => unknown,
): SlotScopeAdapter {
  const binding: ScopedStandardSourceBinding = {
    key: SESSION_ID,
    ctx,
    hooks: {},
    keyedHooks: {},
    props: { sessionId: SessionId(SESSION_ID), useProjection },
  };
  const source = { getSnapshot: () => binding, subscribe: () => () => {} };
  return {
    current: source,
    bindingSource: () => source,
    renderArea: (_binding, props) => props.children,
  };
}

/** 宿主的 `permissions` 投影状态（本 spec 的"宿主"就是它）。 */
interface HostState {
  currentValue: string;
  /** 投影块的序号：客户端按「高 seq 胜」合并（同 seq 的重放被丢掉），每次变更都要往前走。 */
  seq: number;
}

const host: HostState = { currentValue: "workspace-write", seq: 1 };

/** 目录行（上游 `session/list` 的 `SessionSummary` 形状，带上投影块）。 */
function rowOf(state: HostState): Record<string, unknown> {
  return {
    sessionId: SESSION_ID,
    cwd: "/tmp/ui",
    blank: false,
    running: false,
    agentAvailable: true,
    updatedAt: 1,
    projections: {
      kind: "sequenced",
      asOfSeq: state.seq,
      values: { permissions: { currentValue: state.currentValue } },
    },
  };
}

/**
 * mock 宿主的应答表：**只替接缝外侧**（wire 那一端），`session` 组本身走真 `SessionEndpointClient`。
 * `session/list` 每次读宿主当前状态（等价于宿主推送后的一次读取）。
 */
const HANDLERS = {
  "session/list": () => ({ items: [rowOf(host)] }),
  "session/create": () => ({ sessionId: SESSION_ID }),
  "session/page": () => ({ records: [], hasMore: false }),
};

/** `session/control`：本 spec 断的不是这条流，给一条只随 abort 收尾的空流。 */
const STREAMS = {
  "session/control": (_payload: { readonly args?: unknown }, signal: AbortSignal) =>
    emptyStream(signal),
};

/** 命令面替身：`/permission <preset>` 改宿主状态（与真宿主同语义：成功才改）。 */
@Injectable()
class FakeCommandRunner extends CommandRunner {
  readonly submitted: string[] = [];

  async run(_sessionId: SessionId, name: string, input?: string): Promise<CommandExecution> {
    if (name !== "permission" || input === undefined) throw new Error(`没有命令 "${name}"`);
    this.submitted.push(input);
    host.currentValue = input;
    host.seq += 1;
    return {
      commandId: CommandId(`command-${this.submitted.length}`),
      result: { kind: "success" },
    };
  }
}

/**
 * 起 client 侧的真 `sessions` 服务（wire 两个方法由替身承载）。
 * @returns app 与会话服务。
 */
async function boot(): Promise<{
  app: App;
  sessions: SessionController;
  runner: FakeCommandRunner;
}> {
  host.currentValue = "workspace-write";
  host.seq = 1;
  const runner = new FakeCommandRunner();
  const app = await bootstrapApplication({
    providers: [
      { provide: CommandRunner, useFactory: () => runner },
      // 真 `RemoteClient`（只把传输换成 mock 宿主）：`session` 组由真的 `SessionEndpointClient`
      // 自己 `$mount`，wire 那一端由 `HANDLERS` / `STREAMS` 替。
      ...provideClientConnection(
        configure(ClientConnectionDefault, { origin: "http://127.0.0.1:1" }),
      ),
      ...provideClientRemote(),
      ...provideClientRemoteGroups(),
      // 换装行排在消费方之前：`sessions` 行 `onInit` 里的首拉也走 mock 宿主。
      { provide: MockHost, useValue: new MockHost(HANDLERS, STREAMS) },
      MockHostTransport,
      // 会话组客户端形态随数据面一起装（它 `$mount` 那一组 descriptor，`remote.session` 面才存在）。
      ...provideSessionsStore(),
      // 渲染面：座位由**真 renderer** 从根渲染，标准 props（`sessionId` / `useSession` …）由它补，
      // 本 spec 只声明槽位与座位的业务注入面。
      ...provideUi(without(LayoutDefault)),
      // 座位的 `t` 由渲染器从 locale 面合成（`locale: 'permission.access'` 那一格）；locale 行要 configForms。
      ConfigFormsInMemory,
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  const sessions = app.get(SessionController);
  // 先拉一次目录：`session` 那组本 spec 没人 `$mount`（目录面是替身），所以装配期那次首拉等不到挂载、
  // 不会自己发生——这里显式拉，`retain` 才有行可查（`sessions.retain: unknown session` 的来源）。
  await sessions.refresh();
  // 物化 scope：上游 `binding(id)` 只给已 `retain` 过的会话。
  sessions.retain(SessionId(SESSION_ID), { source: "gateway" });
  return { app, sessions, runner };
}

/**
 * 渲染挂载点：每个用例一份 `#root`（渲染器 `mount` 的容器）。
 * @returns 空容器。
 */
function renderContainer(): HTMLElement {
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById("root");
  if (container === null) throw new Error("夹具缺 #root");
  return container;
}

/** chip 的触发按钮的可及名（四种档位文案之一）。 */
const CHIP_NAME = /访问模式|工作区内修改|仅可查看|完全权限/;

/** chip 的触发按钮。 */
function trigger(): HTMLElement {
  return screen.getByRole("button", { name: CHIP_NAME });
}

describe("权限 chip 的 UI（数据面是真实现）", () => {
  test("初始显示宿主当前的档位", { timeout: 20_000 }, async () => {
    const { app, sessions } = await boot();
    await sessions.refresh();
    const mounted = renderChip(app, sessions, renderContainer());
    onTestFinished(() => mounted.unmount());
    await chipMounted();
    expect(trigger().textContent ?? "").toMatch(/工作区内修改/);
  });

  test(
    "选「完全权限」→ 先问 confirm、同意后提交：宿主状态与 chip 文案都变",
    { timeout: 20_000 },
    async () => {
      const { app, sessions, runner } = await boot();
      await sessions.refresh();
      const mounted = renderChip(app, sessions, renderContainer());
      onTestFinished(() => mounted.unmount());
      await chipMounted();

      fireEvent.click(trigger());
      fireEvent.click(await screen.findByText("完全权限"));
      await vi.waitFor(() => {
        expect(mounted.confirmations, "带风险确认的档位要先过 confirm").toEqual([
          "danger-full-access",
        ]);
      });
      await vi.waitFor(() => {
        // 提交的是真 `binding().session.command`，落到命令执行器上。
        expect(runner.submitted, "chip 提交的必须是真的那一行命令").toEqual(["danger-full-access"]);
      });
      expect(host.currentValue, "宿主状态必须变了").toBe("danger-full-access");
      await vi.waitFor(() => {
        expect(trigger().textContent ?? "", "chip 文案必须跟着宿主状态变").toMatch(/完全权限/);
      });
    },
  );

  test("选「仅可查看」直接生效（不需要风险确认）", { timeout: 20_000 }, async () => {
    const { app, sessions, runner } = await boot();
    await sessions.refresh();
    const mounted = renderChip(app, sessions, renderContainer());
    onTestFinished(() => mounted.unmount());
    await chipMounted();

    fireEvent.click(trigger());
    await act(async () => {
      fireEvent.click(await screen.findByText("仅可查看"));
    });
    // 上游新版 `choose` 恒先问 `confirm`，是否弹风险确认由它按 resolver 的 `confirmation` 决定。
    expect(mounted.confirmations, "选择档位要过 confirm").toEqual(["read-only"]);
    expect(runner.submitted).toEqual(["read-only"]);
    expect(trigger().textContent ?? "").toMatch(/仅可查看/);
  });
});

/**
 * 用**真 renderer** 渲染 chip：座位（上游 `PermissionSelect`）注册进 `conversation.input.permission`，
 * 业务注入面（`select` / `useProjection` / 目录）走 `inject`，标准 props（`sessionId` / `useSession` …）
 * 由渲染器补——与生产里那一行完全同一条路。
 * @param app - 装配结果（要它的 `Slots` 与 `UiRendererClient`）。
 * @param sessions - 会话服务。
 * @param container - 渲染挂载点。
 * @returns 卸载函数与 confirm 记下的请求。
 */
function renderChip(
  app: App,
  sessions: SessionController,
  container: HTMLElement,
): { unmount: () => void; confirmations: readonly string[] } {
  const session = sessions.binding(SessionId(SESSION_ID))?.session;
  if (session === undefined) throw new Error("目录行存在时 binding 必须有 session");

  // 上游 chip 的 `useProjection` 是**会话作用域的标准席位**（`ui-session` 合并进来的），真装配里由
  // `session` scope adapter 给；本 spec 只关心投影数据面，所以用 `slots.provideRoot({ props })` 直接交
  // 同一份实现（读真 `binding().session.projections.faceOf`，订阅它推进渲染）。
  const useProjection = (key: string, selector?: (value: unknown) => unknown): unknown => {
    const face = session.projections.faceOf(key);
    return useSyncExternalStore(
      (listener) => face.subscribe(listener),
      () => (selector === undefined ? face.getSnapshot() : selector(face.getSnapshot())),
    );
  };
  // 上游 chip 的 `select`：提交那一行命令，成功后让目录重读（宿主的投影值随之更新）。
  const select = async (preset: string): Promise<boolean> => {
    const result = await session.command(`/permission ${preset}`);
    if (!result.ok) return false;
    await act(async () => {
      await sessions.refresh();
    });
    return true;
  };
  // 目录面：本 spec 的宿主只有三条预设（真行把 `remote.permissionPresets.catalog` 包成这一面）。
  const catalog: PermissionCatalogState = {
    value: {
      options: [
        { value: "read-only", name: "read-only" },
        { value: "workspace-write", name: "workspace-write" },
        { value: "danger-full-access", name: "danger-full-access" },
      ],
      defaultOptions: [
        { value: "read-only", name: "read-only" },
        { value: "workspace-write", name: "workspace-write" },
        { value: "danger-full-access", name: "danger-full-access" },
      ],
      defaultPreset: "workspace-write",
    },
  };
  // 注入面按上游声明给：目录是**可观察源**（渲染器把 `hooks.permissionCatalog` 绑成 `usePermissionCatalog`）。
  // 三个 mode 的展示文案沿用上游内置注册的同一份字典（`displayPermissionPreset` + `accessZh`）：
  // 真装配里这三条由上游 `ui-permission-presets` 的 apply 注册进 `permissionModes`。
  const tAccess = (key: PermissionPresetLabelKey): string => accessZh[key];
  const modes: PermissionModeMap = new Map([
    [
      "read-only",
      (option) => ({ label: displayPermissionPreset("read-only", option.name, tAccess) }),
    ],
    [
      "workspace-write",
      (option) => ({ label: displayPermissionPreset("workspace-write", option.name, tAccess) }),
    ],
    [
      "danger-full-access",
      (option) => ({
        label: displayPermissionPreset("danger-full-access", option.name, tAccess),
        confirmation: {
          title: accessZh["confirm.title"],
          description: accessZh["confirm.description"],
          acknowledgeLabel: accessZh["confirm.acknowledge"],
          cancelLabel: accessZh["confirm.cancel"],
          confirmLabel: accessZh["confirm.enable"],
        },
      }),
    ],
  ]);
  // 风险确认由上游 `PermissionConfirmationHost`（`shell.overlay` 的独立一行）渲染：本 spec 只钉
  // 「chip 把要切的档位交给 `confirm`，拿到同意后再提交命令」这条注入面契约，替身记下请求并同意。
  const confirmations: string[] = [];
  const injected: PermissionSelectInjected = {
    select,
    ensureSettings: () => {},
    confirm: async (preset) => {
      confirmations.push(preset);
      return true;
    },
    cancelConfirmation: () => {},
    hooks: {
      permissionCatalog: { getSnapshot: () => catalog, subscribe: () => () => {} },
      permissionModes: { getSnapshot: () => modes, subscribe: () => () => {} },
      pendingConfirmation: { getSnapshot: () => null, subscribe: () => () => {} },
    },
  };

  const slots = app.get(Slots);
  // 词表：真行在 apply 里注册同一张 `accessZh`（座位要 `t` 才渲染得出文案），这里按**当前语言**注册
  // （语言目录的默认语言由装配决定，写死 `zh` 会让 `bind` 回落到键名）。
  const locale = app.get(Locale);
  // 单语言那一档（见 `conversation-hero` 的同一处注）：两参重载要求八套内置语言齐全。
  locale.register(PERMISSION_ACCESS_NS, "zh", accessZh);
  // 语言目录默认没有激活语言：本 spec 显式切到中文（座位文案断言的就是中文）。
  locale.setLocale("zh");
  // `session` 作用域：座位声明的是 session scope，渲染器从 adapter 拿绑定与 area 渲染器。
  // 绑定里带**真的** `useProjection`（读 `binding().session.projections`），与上游 `ui-session` 行同一份实现。
  // 根标准源：渲染器给每个条目合成的 props 是「根 + 作用域」两层的合并，根这一层要在（空也行）。
  slots.provideRoot({});
  // 作用域的 `ctx` 用上游 binding 给的那颗（`AgentContext`，即会话作用域自己的 cordis ctx）：
  // 渲染器按它算「每个会话一代」的代际 key。
  const scopeCtx = sessions.binding(SessionId(SESSION_ID))?.ctx;
  if (scopeCtx === undefined) throw new Error("binding 没有 ctx：会话作用域没物化");
  slots.installScope("session", sessionAdapterOf(scopeCtx, useProjection));
  slots.register(
    {
      name: "root",
      children: { "conversation.input.permission": { kind: "single", scope: "session" } },
    },
    ChipShell,
  );
  slots.register(
    { name: "conversation.input.permission", locale: PERMISSION_ACCESS_NS, inject: () => injected },
    PermissionSelect,
  );
  return { unmount: app.get(UiRendererClient).mount(container), confirmations };
}

/**
 * 等 chip 上屏（React 的根渲染是异步的：`mount()` 返回时 DOM 还是空的）。
 * @returns 上屏后解析。
 */
async function chipMounted(): Promise<void> {
  await vi.waitFor(() => {
    expect(screen.queryByRole("button", { name: CHIP_NAME })).not.toBeNull();
  });
}

/**
 * 根位置的占据者：把 chip 的座位渲染出来，并给它的 owner props（`locked`）。
 * @param props - 根位置的 props（标准席位由渲染器补，这里只用到 `renderSlot`）。
 * @returns 座位节点。
 */
function ChipShell(
  props: PropsRenderSlots<"conversation.input.permission"> & {
    readonly SessionProvider?: SessionProviderComponent;
  },
): ReactNode {
  const seat = props.renderSlot("conversation.input.permission", { locked: false });
  // 座位的 scope 是 `session`：渲染器给「声明了 session 子位置」的根座位配了 `SessionProvider`
  // （它把作用域绑定喂进上下文），不套它座位就没有会话作用域。
  const SessionProvider = props.SessionProvider;
  const body = SessionProvider === undefined ? seat : createElement(SessionProvider, null, seat);
  return createElement("div", { "data-shell": "" }, body);
}
