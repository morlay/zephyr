// DeepSeek LLM API 扩展注册表：上游注册表类经 `fromCordis` 接管。
import { DeepSeekLlmApiExtensionRegistry } from "@deepseek-ai/dsh-deepseek-llm-api-extensions";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { DeepseekLlmApiExtensions } from "@morlay/dsh-agent/contract";

@Injectable()
export class DeepseekLlmApiExtensionsDefault extends fromCordis(
  DeepseekLlmApiExtensions,
  DeepSeekLlmApiExtensionRegistry,
) {}
