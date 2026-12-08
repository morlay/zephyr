import { provide } from "@morlay/zephyr";
import { WebDefault } from "@morlay/dsh-web-access";
import { WebSearchDeepseek } from "@morlay/dsh-web-access";
import { WebFetchHttp } from "@morlay/dsh-web-access";
import { WebSearchOllama } from "@morlay/dsh-web-access";
import { WebEndpointRow } from "./web.endpoint.ts";

// 两个搜索后端都装：`searchProvider` 只在**调用时**解析（上游 `WebRuntime` 的选择语义是
// "resolved at execution time, never order-dependent"），所以清单顺序不影响"默认选谁"。
export const provideWebAccess = provide([
  // 默认走 ollama（`dsh-plugin-main` 的 ollama-provider-profile 就是这套）；deepseek 那条仍可用。
  { provide: WebDefault, config: { searchProvider: "ollama", fetchProvider: "http" } },
  { provide: WebSearchDeepseek, config: { apiKeyEnv: "DEEPSEEK_API_KEY" } },
  { provide: WebSearchOllama, config: { apiKeyEnv: "OLLAMA_API_KEY" } },
  WebFetchHttp,
  // 「装上游」与「接 wire」是两行：上面几条发布 `web` 服务（provider 注册表 + 目录），这一行继承契约、
  // 把 `web/listProviders` 接到 wire 上（`RemoteGroupsHost` 只认我们自己标了 `@RemoteGroup()` 的实例）。
  // 必须排在 `WebDefault` 之后：它 inject 的 `Web` 就是上面那一行发布的。
  WebEndpointRow,
]);
