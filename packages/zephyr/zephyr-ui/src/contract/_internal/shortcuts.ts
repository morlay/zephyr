// 契约归属：本仓自造 —— 上游的 `ShortcutCommandId` 是品牌类型、没有铸造口（`as` 也不许写），
// 而业务域要注册自己的快捷键（如 `settings.open`）时不该直接依赖上游 shortcuts 包。这里给一个
// 无品牌的铸造口与两个类型的出口，业务域经 `@morlay/zephyr-ui/contract` 拿。
import type { ShortcutCommand, ShortcutCommandId } from "@deepseek-ai/dsh-client-shortcuts/client";

export type { ShortcutCommand, ShortcutCommandId };

/**
 * 这个字符串能不能当 `ShortcutCommandId` 用（品牌只是类型层防混用标记，运行期就是同一个字符串）。
 * @param value - 命令 id。
 * @returns 非空为 true。
 */
function isShortcutCommandId(value: string): value is ShortcutCommandId {
  return value !== "";
}

/**
 * 铸一个 `ShortcutCommandId`（**唯一的铸点**：不写 `as`，用类型守卫收窄）：业务域注册自己的命令时用它，
 * 例如 `ShortcutCommandIdOf("settings.open")`。
 * @param id - 命令 id（非空字符串）。
 * @returns 同一个字符串，类型上是 `ShortcutCommandId`。
 * @throws 空串。
 */
export function ShortcutCommandIdOf(id: string): ShortcutCommandId {
  if (!isShortcutCommandId(id)) throw new Error("[shortcuts] 命令 id 不能为空");
  return id;
}
