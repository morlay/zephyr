// `commands` 两个品牌（`CommandId` / `CommandDefinitionId`）的**铸造器**。
//
// 类型在生成物 `../commands.brand.ts`（从上游 `…/types` 转出）；铸造器上游放在**包根**
// （`export { CommandId } from './brand.ts'`），而那个包根是宿主运行时面（服务类 + cordis 注册副作用）：
// 契约面被 `src/ui/` 引用，按值转出会把整棵宿主树拖进浏览器 bundle。所以这里写一份等价的纯判据 + 铸形
// （上游那两个函数本身就是恒等 cast，同 `dsh-workspace` 的 `WorkspaceId`）。
//
// **名字为什么不是 `CommandId`**：这一面已经由生成物转出了同名的**类型**，再由 `export *` 转出同名值
// 就是两个同名导出来自两个模块（TS2308）。品牌只存在于编译期、铸造器是恒等的，名字取 `…Of`，
// 与本仓的 `settingsNamespaceOf` / `jsonValueOf` 同形。
import type { CommandDefinitionId, CommandId } from "@deepseek-ai/dsh-commands/types";

/**
 * 一个值够不够当命令配对 id：品牌只存在于编译期，运行期的判据是「它是个字符串」。
 * @param value - 待判的值（wire 载荷、事件回放都可能给任意值）。
 * @returns 是字符串为 `true`。
 */
function isCommandId(value: unknown): value is CommandId {
  return typeof value === "string";
}

/**
 * 一个值够不够当命令定义身份（同 {@link isCommandId}：字符串品牌）。
 * @param value - 待判的值。
 * @returns 是字符串为 `true`。
 */
function isCommandDefinitionId(value: unknown): value is CommandDefinitionId {
  return typeof value === "string";
}

/**
 * 把字符串铸成命令配对 id（与上游 `CommandId()` 同形：`id as CommandId`，零运行期行为）。
 * @param value - 执行器铸的那个配对 id（wire 上来的是裸字符串）。
 * @returns 同一个字符串，带 `CommandId` 品牌。
 * @throws TypeError 不是字符串时抛。
 */
export function commandIdOf(value: unknown): CommandId {
  if (!isCommandId(value))
    throw new TypeError(`[command] 命令 id 必须是字符串，拿到 ${typeof value}`);
  return value;
}

/**
 * 把字符串铸成命令定义身份（与上游 `CommandDefinitionId()` 同形）。
 * @param value - 上游目录给出的定义 id（wire 上来的是裸字符串）。
 * @returns 同一个字符串，带 `CommandDefinitionId` 品牌。
 * @throws TypeError 不是字符串时抛。
 */
export function commandDefinitionIdOf(value: unknown): CommandDefinitionId {
  if (!isCommandDefinitionId(value)) {
    throw new TypeError(`[command] 命令定义 id 必须是字符串，拿到 ${typeof value}`);
  }
  return value;
}
