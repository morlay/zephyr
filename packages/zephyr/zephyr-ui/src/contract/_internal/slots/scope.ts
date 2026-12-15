// 作用域机制：**名字由声明方给**，核心只认「一个作用域名 + 它的适配器」。
//
// 注册线（声明）：`@SlotScope({ name })` 标在上游 `SlotScopeAdapter` 的实现类上；装配读它调 `installScope(name, adapter)`。
// 消费线（传递）：上游按 children spec 的 `scope` 取对应 adapter 的 binding，materialize 成 seats 撒进注册项 props；
//              适配层把 props 拆成 `renderSeat(owner, seats)` 的两个参数。
//
// 核心不认识任何具体作用域名（`session` / `session-maybe` 属于会话域自己的模块）。
import type { SlotScopeAdapter } from "@deepseek-ai/dsh-client-ui-slots/client";
import { SlotPosition } from "./slot.ts";
import type { GlobalSeats, NoOwner, SlotClassLike, SlotScopeTable } from "./slot.ts";

/**
 * 带作用域的位置：`extends ScopedSlotPosition<Owner, Seats, Entries>` 声明「这个位置的组件收到那套 seats」。
 *
 * 运行期的作用域由装配 `installScope` 决定（那份 scope 表也在装配里），位置类只声明类型——与 `onInit` 同层。
 */
export abstract class ScopedSlotPosition<
  Owner extends object = NoOwner,
  Seats extends object = GlobalSeats,
  Entries extends string = string,
> extends SlotPosition<Owner, Seats, Entries> {}

/** 作用域安装面：装配用它对每个声明过 `@SlotScope` 的适配器装一次。 */
export interface SlotScopeInstaller {
  /**
   * 装一个作用域的适配器（上游 `installScope` 的语义：撤销归调用方 fiber）。
   * @param name - 作用域名（声明方定义的字符串）。
   * @param adapter - 该作用域的标准源绑定。
   */
  installScope(name: string, adapter: SlotScopeAdapter): void;
}

/**
 * 装配期校验：登记进 scope 表的每个位置都必须 extends 过 `ScopedSlotPosition`。
 *
 * 反了的那一对是「声明了作用域、位置却没有 seats 类型」：运行期会注入 seats、类型上读不到，
 * 这类错位只在渲染时表现为 `undefined is not a function`，所以在装配期就抛。
 * @param table - 装配的 scope 表。
 */
export function assertScopeTable(table: SlotScopeTable): void {
  for (const [position, name] of table) {
    if (!(position.prototype instanceof ScopedSlotPosition))
      throw new TypeError(
        `[slots] 位置 ${position.name} 被登记成作用域 ${name}，但它没有 extends ScopedSlotPosition（seats 类型对不上）`,
      );
  }
}

/** `@SlotScope` 的声明。 */
export interface SlotScopeDeclared {
  /** 作用域名（`session` / `session-maybe` / 别的域自己定的名字）。 */
  readonly name: string;
}

/** 作用域声明的元数据键。 */
export const kSlotScope = Symbol.for("zephyr.slot-scope");

/**
 * 声明「这个类是一个作用域适配器」。
 *
 * 类实现上游 `SlotScopeAdapter`；装配读这个声明并 `installScope(name, new 类(...))`——与 `@Slot` / `@Seat` 同一条注册线。
 * @param declared - 作用域名。
 * @returns 类装饰器。
 */
export function SlotScope(declared: SlotScopeDeclared): (target: SlotClassLike) => void {
  return (target) => {
    Reflect.set(target, kSlotScope, declared);
  };
}

/**
 * 读一个作用域适配器类上的声明。
 * @param target - 适配器类。
 * @returns 声明，或 `undefined`（没标 `@SlotScope`）。
 */
export function slotScopeOf(target: SlotClassLike): SlotScopeDeclared | undefined {
  const found: unknown = Reflect.get(target, kSlotScope);
  if (typeof found !== "object" || found === null) return undefined;
  const name: unknown = Reflect.get(found, "name");
  return typeof name === "string" ? { name } : undefined;
}
