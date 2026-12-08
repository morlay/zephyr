import { provide } from "@morlay/zephyr";
// 端点实现住 `dsh-agent`（`subagents` 这一组的契约也在那里）；这里只把它拼进本包的装配清单。
import { SubagentsEndpointDefault } from "@morlay/dsh-agent/server";
import { provideSubagent } from "./subagent.provide.ts";

/**
 * **wire 子代理**：headless 那几行 + `remote.subagents` 的两条端点。
 *
 * 住包根：本包没有 `src/endpoint/`（`subagents` 的契约在 `dsh-agent`），`server/` 那一面就没有出处。
 */
export const provideSubagentEndpoints = provide([...provideSubagent(), SubagentsEndpointDefault]);
