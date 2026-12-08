// `session` 组用到的 **wire 词汇转出**：生成器只投影端点类与方法面，不转出上游词汇。
//
// 为什么住这里：`@morlay/dsh-session/endpoint` 是**两端共用**的出口——浏览器半取这几个类型时不该去引
// 上游包根（那份带宿主行）。名字的 home 仍是上游 `@deepseek-ai/dsh-api-session-controller/types`，
// 这里只做一次不改变形状的转出。
//
// 只留**真有消费方**的名字（判据：全仓 import 面统计，不是「原来那份清单照搬」）：
// · `SessionControlFrame` / `SessionFollowFrame` / `SessionFollowRequest`：`ui/session.endpoint.client.ts`
//   转发 `follow` / `control` 用；
// · `PromptContentPart` / `QueueAction`：`dsh-conversation/ui/session-submission.ts` 与
//   `agent-ex/session-rdb` 的输入区用。
// 其余上游类型由消费方按需从 `/types` 取——整份清单照搬会把这一面的出口变成杂物间。
export type {
  PromptContentPart,
  QueueAction,
  SessionControlFrame,
  SessionFollowFrame,
  SessionFollowRequest,
} from "@deepseek-ai/dsh-api-session-controller/types";
