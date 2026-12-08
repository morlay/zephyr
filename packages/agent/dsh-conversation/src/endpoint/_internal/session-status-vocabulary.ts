// `sessionStatus` 组的 **wire 词汇**：上游 `@deepseek-ai/dsh-client-ui-session-status/types` 的三个类型。
//
// 为什么住这里：生成器只投影**服务 / 端点**，词汇不产——它产出的 `session-status-service.contract.ts`
// 只 `import type` 这三个（不转出）。而 `./endpoint` 是两端共用的公开出口，浏览器半取这几个类型时
// 不该去引上游包的包根（那份包根带 UI 行，会把 React 那一套拖进宿主闭包）。
// `SessionReadState` 本仓当前零引用（grep 全仓只剩这一处转出），保留是**不改公开面**：删它是
// 另一个决定，得先确认没人从 `@morlay/dsh-conversation/endpoint` 取它。
export type {
  SessionReadAction,
  SessionReadFrame,
  SessionReadState,
} from "@deepseek-ai/dsh-client-ui-session-status/types";
