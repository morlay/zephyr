// 终端会话身份的品牌：上游把它放在**包根**上（`./types` 不在包 `exports` 里），按值转出会给契约面收一条
// 到上游包根的运行期边——契约面被 ui 与扩展层引用，所以这里写一份等价的纯 cast（与 `dsh-workspace` 的
// `WorkspaceId` 同一处置）。类型那层只是 `import type`，运行期零边。
import type { TerminalSessionId as TerminalSessionIdType } from "@deepseek-ai/dsh-terminal";

/**
 * 终端会话身份：品牌类型（上游 `TerminalSessionId` 的等价副本）。
 */
export type TerminalSessionId = TerminalSessionIdType;

/**
 * 一个值够不够当终端会话身份：品牌只存在于编译期，运行期的判据是「它是个字符串」。
 *
 * 判据写成守卫而不是在铸造函数里 `as`：守卫收窄之后 `return value` 就是真类型（同 `dsh-workspace` 的
 * `WorkspaceId`）。
 * @param value - 待判的值（注册表铸造的、或从别处来的 id）。
 * @returns 是字符串为 `true`。
 */
function isTerminalSessionId(value: unknown): value is TerminalSessionId {
  return typeof value === "string";
}

/**
 * 把注册表铸造的字符串标成终端会话身份（与上游 `TerminalSessionId()` 同形：纯 cast，零运行期行为）。
 * @param value - 注册表铸造的原始 id。
 * @returns 同一个字符串，带终端会话品牌。
 * @throws TypeError 不是字符串时抛（品牌只在编译期存在，早报比带病往下传清楚）。
 */
export function TerminalSessionId(value: unknown): TerminalSessionId {
  if (!isTerminalSessionId(value)) {
    throw new TypeError(`[terminal] 终端会话 id 必须是字符串，拿到 ${typeof value}`);
  }
  return value;
}
