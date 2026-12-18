// Tools（工具注册表，绑定契约）。
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { ToolRuntime } from "@deepseek-ai/dsh-tools";
import { Tools } from "@morlay/dsh-agent/contract";
import { SystemPrompt as SystemPromptContract } from "@morlay/dsh-agent/contract";

@Injectable()
export class ToolRegistryDefault extends fromCordis(Tools, ToolRuntime, {
  deps: { systemPrompt: SystemPromptContract },
}) {}
