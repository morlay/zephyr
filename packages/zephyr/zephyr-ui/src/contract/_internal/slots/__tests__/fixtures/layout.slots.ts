// 一页看懂：位置是注入令牌、座位继承 `SlotSeat<位置>`、父用 `inject(位置)` 渲染子位置。
//
// 生成物的形状样本（`ui-layout` 一户）：每个位置一个类；子位置只在装饰器里声明（供上游交代 spec），
// 父要渲染哪个子位置就 `inject` 哪个——与 zephyr 的「按需注入」同一条纪律。
import type { ReactNode } from "react";
import { inject } from "@morlay/zephyr";
import type {
  HostObservable,
  SlotScopeAdapter,
  StandardSourceBinding,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import {
  ScopedSlotPosition,
  SlotScope,
  slotScopeOf,
  type SlotScopeInstaller,
} from "../../scope.ts";
import {
  Seat,
  Slot,
  SlotPosition,
  SlotSeat,
  childrenSpecOf,
  slotMetaOf,
  slotSpecOf,
  type SlotEntry,
  type SlotMeta,
  type SlotRegistrar,
} from "../../slot.ts";

// ---- 1. owner props：父在渲染点上给的那一份 ----

/** 左栏占用者收到的 owner props（上游 `SidebarOwnerProps`）。 */
export interface SidebarOwnerProps {
  /** 关闭时抽屉隐藏、其它浏览器列保留控制轨。 */
  readonly collapsed: boolean;
  /** 渲染宽度（px）。 */
  readonly width: number;
  /** 以覆盖抽屉呈现。 */
  readonly drawer: boolean;
}

/** 右栏占用者收到的 owner props（上游 `RightbarOwnerProps`）。 */
export interface RightbarOwnerProps {
  /** 正常模式下的解析宽度（px）。 */
  readonly width: number;
  /** 是否能容下正常右栏。 */
  readonly canShow: boolean;
}

// ---- 2. 位置：一个令牌 + 一份渲染面（`inject(位置)` 拿的就是它） ----

/** 左栏：单占，占用者替换整列。 */
@Slot({ key: "sidebar", kind: "single" })
export abstract class SidebarSlot extends SlotPosition<SidebarOwnerProps> {}

/** 中央面板：按侧栏项 id 选。 */
@Slot({ key: "main", kind: "keyed" })
export abstract class MainSlot extends SlotPosition {}

/** 右栏：单占。 */
@Slot({ key: "rightbar", kind: "single" })
export abstract class RightbarSlot extends SlotPosition<RightbarOwnerProps> {}

/** 会话作用域的位置：`implements SessionScoped` 表示组件收到会话 seats（作用域由装配 installScope 决定）。 */
// ---- 2.5 作用域：适配器是一个声明（`@SlotScope`），名字与 seats 由业务侧给 ----

/** 会话作用域的 seats（业务侧自己声明；机制不认识它）。 */
export type DemoSessionSeats = { readonly useSession: () => { readonly id: string } | undefined };

/** 空的标准源绑定（装配会按会话给真的）。 */
const absentBinding: StandardSourceBinding = {
  key: undefined,
  hooks: {},
  keyedHooks: {},
  props: {},
};

/** 值包成 observable。 */
function observableOf<T>(value: T): HostObservable<T> {
  return { getSnapshot: () => value, subscribe: () => () => undefined };
}

/** 会话作用域的适配器：实现上游 `SlotScopeAdapter`，名字写在 `@SlotScope` 上。 */
@SlotScope({ name: "session" })
export class DemoSessionScope implements SlotScopeAdapter {
  /** 当前绑定（这里恒为空；真实现按会话切）。 */
  readonly current = observableOf(absentBinding);

  /**
   * 按显式目标取绑定。
   * @returns 绑定来源。
   */
  bindingSource(): HostObservable<StandardSourceBinding> {
    return this.current;
  }
}

/** 会话作用域的位置：`extends ScopedSlotPosition<Owner, Seats>` 只声明 seats 类型，scope 由装配给。 */
@Slot({ key: "session.mode.chip", kind: "single" })
export abstract class SessionModeChipSlot extends ScopedSlotPosition<{}, DemoSessionSeats> {}

/** 框架根：子位置只在装饰器里声明（运行期交代 spec 用）。 */
@Slot({
  key: "root",
  kind: "single",
  children: {
    sidebar: SidebarSlot,
    main: MainSlot,
    rightbar: RightbarSlot,
    "session.mode.chip": SessionModeChipSlot,
  },
})
export abstract class FrameSlot extends SlotPosition {}

// ---- 3. 消费：座位（继承 `SlotSeat<位置>`，owner 由位置约束） ----

/** 注入：右栏自己顶上这个位置，依赖用字段注入拿。 */
@Seat(RightbarSlot)
export class RightbarSeat extends SlotSeat<typeof RightbarSlot> {
  /**
   * 渲染右栏座位。
   * @param owner - 父给的 owner props。
   * @returns 渲染结果。
   */
  override renderSeat(props: RightbarOwnerProps): ReactNode {
    return props.canShow ? props.width : null;
  }
}

/** 替换：优先级更小即顶上默认实现；`replaces` 声明「我替的是谁」。 */
@Seat(SidebarSlot, { priority: -1, replaces: RightbarSeat })
export class CompactSidebarSeat extends SlotSeat<typeof SidebarSlot> {
  /**
   * 渲染左栏座位。
   * @param owner - 父给的 owner props。
   * @returns 渲染结果。
   */
  override renderSeat(props: SidebarOwnerProps): ReactNode {
    return props.collapsed ? null : props.width;
  }
}

// ---- 4. 消费：父座位按需注入子位置来渲染 ----

/** 框架座位：要渲染哪个子位置就 `inject` 哪个，类型即那个位置的 owner。 */
@Seat(FrameSlot)
export class AppFrameSeat extends SlotSeat<typeof FrameSlot> {
  /** 左栏的渲染面。 */
  private readonly sidebar = inject(SidebarSlot);

  /**
   * 渲染框架。
   * @returns 渲染结果。
   */
  override renderSeat(): ReactNode {
    return this.sidebar.render({ collapsed: false, width: 280, drawer: false });
  }
}

// ---- 5. 消费：运行时注册（非声明式那条路） ----

/**
 * 运行期注册的组件：收 owner props 与注册处 inject 的 `close`。
 * @param props - 组件 props。
 * @returns 渲染结果。
 */
export function RightbarPanel(
  props: RightbarOwnerProps & { readonly close: () => void },
): ReactNode {
  return props.canShow ? props.width : null;
}

// ---- 6. 消费：装配处注册与读 ----

/**
 * 装配处：注册一个座位、读一次右栏的注册项。
 * @param slots - 装配里的注册面。
 * @param rightbar - 右栏的渲染面（读面也在它上面）。
 * @param close - 右栏自己的关闭动作。
 * @returns 这次注册的撤销函数。
 */
export function install(
  slots: SlotRegistrar,
  rightbar: RightbarSlot,
  close: () => void,
): () => void {
  const undo = slots.register(RightbarSlot, RightbarPanel, { inject: () => ({ close }) });
  const entries: readonly SlotEntry[] = rightbar.entries();
  rightbar.version();
  rightbar.declared();
  rightbar.onChange(() => undefined);
  return entries.length >= 0 ? undo : undo;
}

/** 装配：把声明过 `@SlotScope` 的适配器装上（注册线）。 */
export function installScopes(slots: SlotScopeInstaller): void {
  const declared = slotScopeOf(DemoSessionScope);
  if (declared !== undefined) slots.installScope(declared.name, new DemoSessionScope());
}

/** 位置元数据的读法（装配与诊断用）。 */
export function meta(slot: typeof SidebarSlot): SlotMeta | undefined {
  return slotMetaOf(slot);
}

/** 子表 → 上游 children 的 spec（装配处注册父位置时用它，不再手写 spec）。 */
/** 装配的 scope 表：位置类 → 作用域名（上游 spec 只认三档）。 */
export const demoScopes = new Map<typeof SessionModeChipSlot, "root" | "session">([
  [SessionModeChipSlot, "session"],
]);

export const frameSpecs = childrenSpecOf(FrameSlot, demoScopes);

/** 单个位置的 spec。 */
export const sidebarSpec = slotSpecOf(SidebarSlot);
