// 装配排查的**位置声明读口**：某个位置 key 有没有被声明过。
//
// **不是上游投影**（框架层红线④）：上游 `SlotRegistry` 的服务面上没有 `declared` 这个名字（声明查的是
// 内部方法 `specDynamic` 那一层）。这是我们额外要的能力，所以独立成一个 `@Injectable`、由适配层桥接，
// **不带上游名**。
//
// ⚠️ **dsh 形态下本契约不存在**：`SlotsDefault` 才提供它（dsh 形态装的是上游 `SlotRegistry`）。
// 消费方一律 `inject.optional(SlotLedger)` 并自带 absent 分支——「拿不到」不是错误，是这种形态的常态。
import { Injectable } from "@morlay/zephyr";
// 契约归属：本仓自造 —— 上游没有这个服务面（是另立的能力，不是投影）；出处见 ./index.ts 的对应那一条。

/** 位置声明读口（诊断用；上游没有对应能力）。 */
@Injectable()
export abstract class SlotLedger {
  /**
   * 某个位置**是否被声明过**（占据者的 `register({ children })` 里写了它）。
   *
   * 与 `Slots.snapshot()` 的区别：`snapshot()` 只列**有 occupant** 的位置——声明了但还没有条目的位置
   * 在那边看不见，而装配排查最常问的正是这一句（「上游那段 `register` 到底跑了没」）。
   * @param name - 位置 key。
   * @returns 声明过为 `true`。
   */
  abstract declared(name: string): boolean;
}
