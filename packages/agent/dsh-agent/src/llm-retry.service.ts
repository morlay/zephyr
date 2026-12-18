// LLM 重试（纯实现行，不声明契约）。
import * as LlmRetryPlugin from "@deepseek-ai/dsh-llm-retry";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SessionProjections } from "@morlay/dsh-session/contract";
import { Agents } from "@morlay/dsh-agent/contract";

@Injectable()
export class LlmRetry extends fromCordis(LlmRetryPlugin, {
  deps: { agents: Agents, sessionProjections: SessionProjections },
}) {
  // 两个字段都是**依赖**（上游 `inject` 声明的名字），走第三参数。
}
