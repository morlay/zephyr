// 对话域的包根：**本域的实现类与装配函数**。
//
// 契约**不从包根转出**：包根同时出服务实现与装配函数（那些拖宿主依赖），
// 浏览器半引一次包根就把宿主实现带进前端 bundle——要契约走 `./contract` / `./endpoint` 出口。

// 上游 `skills` 组那个类归**会话域的包根**（本仓是 `@deepseek-ai/dsh-api-session-controller` 的唯一 owner）：
// 技能域的注册表行从这里取，不直连上游包。
// 上游 `dsh-api-session-controller` 那面的本地承载者是会话域：宿主服务类从它的宿主值面取。
export { SessionSkillCatalog } from "@morlay/dsh-session/server";

// 两个**纯值**词汇也从包根出，不进 `./contract`：上游没有 client-safe 子路径，按值转出会给契约面
// 收一条到宿主根的运行时边，而契约面被 ui 引用（判据见 `.agents/designs`）。
// 消费方都是宿主侧（`better-session` 的标题折叠与 RDB storage takeover）。
export { foldSessionTitle } from "@deepseek-ai/dsh-session-title";
// 标题 provider 的品牌铸造器（**值**）：住宿主值面（包根）。契约面（两端共用）只出类型——
// 上游那个铸造器在包根，按值从契约面转出会把整份上游包根拖进浏览器闭包。
export { SessionTitleProviderId } from "@deepseek-ai/dsh-session-title";

// 交付物与标题：它们不是独立域，属会话域的一部分（实现随包根导出）。
export * from "./deliverable.service.ts";
export * from "./session-title.service.ts";
export * from "./first-prompt-llm.service.ts";
