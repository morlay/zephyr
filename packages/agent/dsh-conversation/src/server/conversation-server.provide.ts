import { provide, type ProviderFeature, type ProviderList } from "@morlay/zephyr";
import { provideApiSession } from "./api-session.provide.ts";
import { ClientRowSettingsDefaults } from "./client-settings-defaults.service.ts";
import { provideDeliverables } from "./deliverable.provide.ts";
import { provideSessionTitleLlm } from "./first-prompt-llm.provide.ts";
import { provideSessionReference } from "./session-reference.provide.ts";
import { provideSessionRemote } from "./session-remote.provide.ts";
import { provideSessionTitle } from "./session-title.provide.ts";
import { provideSidechat } from "./sidechat.endpoint.ts";

/**
 * 对话域的**宿主半**：一个入口装完本包的宿主面（装配面只写 `[...provideConversationServer()]`）。
 *
 * 内部的先后就是依赖顺序，调用方不再知道行与行谁先谁后：
 * 1. 会话数据面（store / 投影 / 查询）与 wire 行（`toolResults` / `openInApp`）——`provideSessionRemote`，
 *    **自带三份 root**；
 * 2. 会话引用解析（`sessionReferenceResolver`）；
 * 3. 端点半（上游 `SessionController` 一族，要 agent / 附件 / 上传 / 工作区 / working-directory）；
 * 4. 旁支会话（`sidechat`）的宿主行：浏览器半（`provideSidechatUi()`）调的那一组。它要的 8 份依赖没有
 *    一份在本域（`agents` / `agentDefaultModel` / `systemPrompt` 归 agent 域，`workspaceRegistry` 归
 *    工作区域，其余四份是第 1 段的数据面与会话控制器），所以它与第 3 段一样靠 `inject` 字段给的边定位置，
 *    不靠这一份清单的顺序；
 * 5. 本域两条品牌浏览器端行（`ui-chat` / `ui-settings-general`）的**宿主半**：注册它们的 `Config` 并给装配层
 *    默认值（`ClientRowSettingsDefaults`）。它只碰 `SettingSchema`（optional），装不装设置机制都不影响别的行；
 * 6. 标题两行（服务 + 首条提示的 LLM 版）；
 * 7. 交付物两行（`workspaceChanges` 数据源 + `/api/present.*` 路由）。
 *
 * **不要再并列装 `provideSession()`**：第 1 段已经带了真 store 行，重复注册会抛
 * `service "sessions" has been registered`。
 *
 * @param features - 整份宿主面的清单变换（应用里用 `without(SessionQuerySqlite)` 换成 RDB 查询、
 * `without(SessionDataDefault)` 剔掉装配面已装过的那一行）。
 * @returns provider 清单。
 */
export function provideConversationServer(...features: ProviderFeature[]): ProviderList {
  return provide([
    ...provideSessionRemote(),
    ...provideSessionReference(),
    ...provideApiSession(),
    ...provideSidechat(),
    ClientRowSettingsDefaults,
    ...provideSessionTitle(),
    ...provideSessionTitleLlm(),
    ...provideDeliverables(),
  ])(...features);
}
