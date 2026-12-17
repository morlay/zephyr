// 语言提醒的契约：上一步模型输出非中文时，下一步 pre-step 注入一条提醒。
// 开关由模式生效值给（`SessionMode` 的 `installFor` 调 `setEnabled`，像 `ContextAssembler.setInstructions`）；
// 这里不给读面：消费方只有 `SessionMode` 与装配清单。
import type { Agent } from "@morlay/dsh-agent/contract";
import { Injectable } from "@morlay/zephyr";

@Injectable()
export abstract class LanguageReminder {
  // 这个会话要不要做语言提醒（生效值 = 模式覆盖 ?? 部署默认）。
  abstract setEnabled(agent: Agent, on: boolean): void;
}
