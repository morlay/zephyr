# @morlay/dsh-conversation

**对话域（BFF）**：会话界面 + 端点聚合。

- 会话界面（`@morlay/dsh-conversation/ui`）：会话布局与各域槽位（chat / tool / attachment /
  secret-mask / subagent / trajectory / workflow-run / deliverables 的行由各域自己提供）、客户端
  `SessionController`，以及整装入口 `provideConversationUi()`。设置面板（模型选择 / 通用 / 外观）、
  权限面、批准弹层与用户提问的位置都在这一面里，随整装入口一起装。
- 端点聚合（`@morlay/dsh-conversation/server`）：会话端点（上游 `SessionController` 那一族）、会话引用、
  文件引用、`toolResults/watch` 的宿主行，外加标题两行与交付物两行，整装入口 `provideConversationServer()`。
- 本域两条浏览器端行（`ui-chat` / `ui-settings-general`）的**宿主半**：`ClientRowSettingsDefaults`
  注册这两个命名空间的 `Config` 并给装配层默认值（`transcriptView` / `welcomeNoticeVersion`）。两份
  `Config` 与欢迎通知的命名空间 / 版本是**本包宿主侧的内联**（`src/server/client-row-settings.ts`，出处与
  「与上游同步」义务写在那个文件头上），不 import 上游那两条浏览器半专属的行；默认值只能在宿主给——
  上游这两行的浏览器半 `apply` 只吃 `ctx`，见[设计记录](../.agents/designs/20261127-上游client行的展示默认值.md)。

## 用法

两个面两个入口：装配面只写这两行，**行与行的先后由入口内部组合**，调用方不按顺序手拼本包的行。

```ts
// 宿主半：数据面（三份 root）+ 引用解析 + 端点 + 标题 + 交付物
bootstrapApplication({
  providers: [...provideConversationServer(without(SessionQuerySqlite), without(SessionDataDefault))],
});

// 浏览器半：目录数据面 + 壳 + 侧栏与主视图 + 输入区 + 交付物卡片 + 设置 + 权限 / 批准 / 提问
bootstrapApplication({ providers: [...provideConversationUi()] });
```

**例外清单**（保留的细分入口只有一个差异：装宿主面的**一部分**——不带标题与交付物那两段，
因为它们的读者是别的包的整装用例，那些装配里没有配置域）：

| 入口                        | 装的是什么                                                          | 谁在装                                                                     |
| --------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `provideSessionRemote()`    | 数据面三份 root（store / 投影 / 查询）+ `toolResults` / `openInApp` | `dsh-skill` 的端点与引用用例、`session-rdb` 的 e2e 宿主（不装端点控制器行） |
| `provideApiSession()`       | 上游 `SessionController` 一族 + `fileReferences` 自派发宿主面       | 同上（只验端点那一半）                                                     |
| `provideSessionReference()` | `sessionReferenceResolver` + `candidates`                           | 同上（只有一行、不吃数据面根）                                             |

其余细分 `provideXxx`（`provideSessionsStore` / `provideSessions` / `provideSessionShell` /
`provideSessionSlots` / `provideSettingHost` / `provideSettingUi` / `provideDeliverablesUi` / …）**不转出**：
它们只被两个整装入口组合，包内用例按相对路径取。要单独换其中一行，用 `without(<实现类>)` 表达。

## 定位：BFF 层

它是**场景聚合**，不是能力包：只依赖 `dsh-*` 能力包与 `zephyr*`，**不**依赖 `agent-ex`，也不拥有
其它域的类型与实现——那些从下层的能力包取（例如会话数据面是 `@morlay/dsh-session`）。

## 它拥有什么：四个面，没有数据面

BFF 的判据不是"名字里带 conversation"，而是**它直接 import 的上游包落在哪个面**。本包的上游清单
（`just audit` 的 `dsh-conversation` 行）只有这三个面：

| 面                 | 上游包                                                                                                                       | 是什么                                                                                                                                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **端点（宿主）**   | `@deepseek-ai/dsh-api-session-controller` · `dsh-session-reference` · `dsh-file-reference-local`                             | 三个 wire 端点组：`session` / `sessionReference` / `fileReferences`（`dsh-file-reference-local` 是最后一组里 `@` 引用候选的本地实现，没有独立数据面）                                                          |
| **界面（client）** | 31 个 `@deepseek-ai/dsh-client-ui-*`                                                                                         | 会话 / 输入 / 侧栏（3 个）/ 附件 / 子代理 / 工具 / 轨迹 / 工作流 / 引用 / 密文 / 聊天                                                                                                                          |
| **传输**           | `@deepseek-ai/dsh-api-gateway` 的 **`/client` 子路径**                                                                       | 只有 `RemoteStream`——浏览器半的流式 remote 助手（`ui/remote-session.ts`）。**不是**宿主 gateway：本包不碰 `/api` 的 rpc 分派与 peer 准入                                                                       |

**「界面的宿主半」不是第四个面，也不再直连上游**：两条设置命名空间（`ui-chat` / `ui-settings-general`）的
`Config` 与欢迎通知的命名空间 / 版本，是 `src/server/client-row-settings.ts` 里的**内联**——上游那三档
（`dsh-client-ui-chat` / `dsh-client-ui-settings-general` 的包根、`dsh-client-ui-settings-models` 的
`src/onboarding-copy.ts`）是浏览器半专属的行，宿主侧值引它们就把渲染链拖进宿主进程（`just audit` 的值面判据 1）。
出处与「与上游同步」义务写在内联文件头上，`__tests__/client-settings-defaults.spec.ts` 把内联的 schema / 常量
对上游做相等断言（上游一动用例红）。注册与装配层默认值仍由 `ClientRowSettingsDefaults` 给。

**没有数据面**：`dsh-session` / `dsh-session-persistence` / `dsh-session-query` / `dsh-session-projection*` /
`dsh-storage*` 一条都不在本包的上游清单里——它们分别归 `dsh-session` / `dsh-session-persistence` /
`dsh-storage` 三个域。下次想往这里塞 `dsh-session*`，这张表就是拒绝的依据：数据面归数据域的包，
BFF 只做**端点 + 界面 + 传输助手**。

## 历史

本包原名 `dsh-session-api`（那时只有宿主端点行）。改名与「会话界面整块搬进来」是同一批：
界面的 home 是对话域，数据面留在 `dsh-session`。
