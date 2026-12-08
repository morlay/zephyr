// 上游 descriptor → 我们对外暴露的条目：**两者现在是同一个类型**（`CommandDescriptor`，词汇的 home 在上游），
// 所以这里只留一层直通——调用点在，将来要投影字段时改这一处。
import type { CommandDescriptor } from "@deepseek-ai/dsh-commands/types";

/**
 * 一条命令的对外形状。
 * @param descriptor - 上游 `CommandRuntime.list(agent)` 的返回项。
 * @returns 同一份（类型是别名，不再手抄字段）。
 */
export function commandEntryOf(descriptor: CommandDescriptor): CommandDescriptor {
  return descriptor;
}
