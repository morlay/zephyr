// `mcpManager` 这一组的宿主实现：继承 `endpoint/` 的契约类，方法转发到上游 `McpServerManager`
// （`McpManagerDefault` 已经把那个实例挂在 `McpManager` 上，这里不重复 mount）。
import { inject, Injectable } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import type { McpProbeResult } from "@deepseek-ai/dsh-mcp-client/types";
import type { McpManagedServerView } from "@deepseek-ai/dsh-mcp-manager/types";
import { McpManager } from "@morlay/dsh-agent/contract";
import { McpManagerEndpoint } from "@morlay/dsh-agent/endpoint";

/** `mcpManager` 组的宿主实现。 */
@RemoteGroup()
@Injectable()
export class McpManagerEndpointDefault extends McpManagerEndpoint {
  private readonly manager = inject(McpManager);

  override probe(name: string, signal?: AbortSignal): Promise<McpProbeResult> {
    return this.manager.probeFromClient(name, signal ?? new AbortController().signal);
  }

  override restart(name: string): Promise<void> {
    return this.manager.restart(name);
  }

  override watch(signal?: AbortSignal): AsyncIterable<McpManagedServerView[]> {
    return this.manager.watch(signal ?? new AbortController().signal);
  }
}
