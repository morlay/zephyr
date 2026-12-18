// 上游 timeline（实验包）的宿主半：任务树 / 进度条 / 定时报告。
//
// 只做装配行：上游 `inject` 的六个名字由依赖表按上游名交给上游（我们的令牌就是同名契约：
// `agents` / `sessions` / `sessionProjections` / `tools` / `llm` / `systemPrompt`），
// 于是内核能给这一行排出依赖边（拓扑序）、缺谁在装配期点名。配置走上游 `Config` 的 schema 默认值
// （`fromCordis` 拿 `{}` 过一遍 schema），本行不加 `configure`。
//
// 这一行不发布服务：它的产出全是副作用（工具 / 命令 / 投影 / 报告 / 提示），所以没有契约令牌。
import * as TimelinePlugin from "@deepseek-ai/dsh-timeline";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Agents, Llm, SystemPrompt, Tools } from "@morlay/dsh-agent/contract";
import { SessionProjections, Sessions } from "@morlay/dsh-session/contract";

/** timeline 的宿主半行。 */
@Injectable()
export class TimelineDefault extends fromCordis(TimelinePlugin, {
  deps: {
    agents: Agents,
    sessions: Sessions,
    sessionProjections: SessionProjections,
    tools: Tools,
    llm: Llm,
    systemPrompt: SystemPrompt,
  },
}) {}
