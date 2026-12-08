// McpResources（工具/策略实现行）：契约在前（`mcpResources` 令牌与名字从契约来），上游 `McpResourceRuntime` 是它包装的实现。
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { McpResourceRuntime } from "@deepseek-ai/dsh-mcp-resources";
import { McpResources, Tools } from "@morlay/dsh-agent/contract";

@Injectable()
export class McpResourcesDefault extends fromCordis(McpResources, McpResourceRuntime) {
  tools = inject(Tools);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, { tools: this.tools });
  }
}
