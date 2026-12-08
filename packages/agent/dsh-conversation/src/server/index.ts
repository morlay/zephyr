// 会话 API 面的宿主行（`./server` 入口）。
//
// 为什么单独成包：这些行要 agent 域的能力（`Agents` / `Llmd` / `AgentDefaultModel`），
// 而 `dsh-agent` 又依赖 `dsh-session`——留在 `dsh-session` 里就成了会话域反向依赖 agent 域的环。
//
// **装配面只从这里取一个入口**：`provideConversationServer()` 内部按依赖顺序组合本包宿主半的全部行。
// 下面三段细分入口是「宿主面的部分栈」（别的包的整装用例要装它们、且不要标题 / 交付物那两段），
// 差异写在各自的导出注释上；包内自用的细分（标题 / 首提示 LLM / 交付物）不从这里转出。
export { provideConversationServer } from "./conversation-server.provide.ts";
export {
  ApiSessionControllerHost,
  FileReferenceServiceRow,
  provideApiSession,
} from "./api-session.provide.ts";
// `fileReferences` 组的宿主面（自派发：上游把 `@Remote` 标在基类上，网关的 SRC 回退扫不到）。
export { FileReferencesEndpointRow } from "./file-references.endpoint.ts";
// `remote.sessionReferenceResolver` 的宿主面（上游 `SessionReferenceResolver` + `candidates` 端点）。
export { provideSessionReference } from "./session-reference.provide.ts";
export { SessionReferenceDefault } from "./session-reference-resolver.endpoint.ts";
// 数据面 + wire 行（三份 root / `toolResults` / `openInApp`），不含端点控制器行。
export { provideSessionRemote } from "./session-remote.provide.ts";
// `toolResults` 组的两行（上游 `ui-trajectory` 的 host 入口 + 继承契约的 wire 端点）：端点属对话域。
export { ToolResultsDefault } from "./tool-results.service.ts";
export { ToolResultsEndpointRow } from "./tool-results.endpoint.ts";
// `ui-open-in-app` 的 host 半：三条 HTTP 路由（浏览器那次「打开方式」是 HTTP 读，不是 remote 方法）。
export { OpenInAppHost, OpenInAppHostRow } from "./open-in-app.service.ts";
