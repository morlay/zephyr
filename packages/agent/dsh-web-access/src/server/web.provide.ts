import { configure, provide } from "@morlay/zephyr";
import { ToolWeb } from "@morlay/dsh-web-access";
import { WebDefault } from "@morlay/dsh-web-access";
import { WebSearchDeepseek } from "@morlay/dsh-web-access";
import { WebFetchHttp } from "@morlay/dsh-web-access";
import { WebSearchOllama } from "@morlay/dsh-web-access";
import { WebEndpointRow } from "./web.endpoint.ts";

/**
 * web 访问的**唯一装配入口**（宿主半）：两个搜索后端 + 抓取后端 + `web/*` 的 wire 行 + 给 agent 的工具行。
 *
 * 配置走 `configure`（`provide` 的第二个参数）：`Config` 的类型只在 patch 上推导。
 * 两个搜索后端都装——`searchProvider` 只在**调用时**解析（上游 `WebRuntime` 的选择语义是
 * "resolved at execution time, never order-dependent"），清单顺序不影响"默认选谁"。
 *
 * 工具行（`web_fetch` / `web_search`）要 `Tools` / `SystemPrompt`：只要后端的部署用
 * `provideWebAccessServer(without(ToolWeb))` 剔掉它，就不会被拖进 agent 栈。
 */
export const provideWebAccessServer = provide(
  [
    WebDefault,
    WebSearchDeepseek,
    WebSearchOllama,
    WebFetchHttp,
    // 「装上游」与「接 wire」是两行：上面几条发布 `web` 服务，这一行继承契约、把 `web/listProviders`
    // 接到 wire 上（`RemoteGroupsHost` 只认我们自己标了 `@RemoteGroup()` 的实例），必须排在 `WebDefault` 之后。
    WebEndpointRow,
    ToolWeb,
  ],
  [
    // 默认走 ollama（`dsh-plugin-main` 的 ollama-provider-profile 就是这套）；deepseek 那条仍可用。
    configure(WebDefault, { searchProvider: "ollama", fetchProvider: "http" }),
    configure(WebSearchDeepseek, { apiKeyEnv: "DEEPSEEK_API_KEY" }),
    configure(WebSearchOllama, { apiKeyEnv: "OLLAMA_API_KEY" }),
  ],
);
