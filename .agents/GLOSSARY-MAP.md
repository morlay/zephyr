# 定义权地图

一个概念只有一个定义处：**定义它的包持有它，别处只引用**。这一份回答三件事：概念归谁、定义在哪、其他包怎么用它。

## 定义权

- **装配清单 · 装配行 · 装配内核 · 域装配函数 · feature · 令牌 · 适配行** —— 定义在 [`zephyr` 术语表](../packages/zephyr/zephyr/.agents/GLOSSARY.md)；
  能力层与扩展层写自己的域装配函数（扩展），装配层只写清单内容（消费）。
- **api-group · api 契约 · 出站发送器 · openapi 文档** —— 定义在 [`zephyr-app` 术语表](../packages/zephyr/zephyr-app/.agents/GLOSSARY.md)；各域按它声明 REST 契约（消费）。
- **界面模块 · 位置 · 视图 · 槽位 · 客户端模块** —— 定义在 `packages/zephyr/zephyr-app`（设计与 README）；各层浏览器半声明位置与视图（消费），不另造说法。
- **配置页语汇（页读数 · 字段树 · 草稿 · 字段槽）** —— 定义在 [`zephyr-ui` 术语表](../packages/zephyr/zephyr-ui/.agents/GLOSSARY.md)；设置面与各域引用（消费）。
- **运行模式（mode）· 工作区配置 · 装配根（`profileDir`）· 数据根** —— 定义在 `packages/zephyr/zephyr-cli`（部署值与解析）与
  `packages/zephyr/zephyr-app`（`AppEnv` 注入面）；装配层写本部署那一份配置内容与部署值，行内只经 `AppEnv` 读、不拼路径（[目录契约](../packages/zephyr/zephyr-app/.agents/designs/20261114-目录契约.md)）。
- **部署值 · 宿主装配面 · 补洞行（本部署不写）** —— 定义在[装配层](../apps/zephyr-custom/.agents/designs/20261113-装配层.md)；包只读部署值的只读面（消费），不读环境、不猜数据根。
- **日志语汇（记录 · 出口 · 日志出口 `logSink`）** —— 定义在 [`zephyr-log` 的记录](../packages/zephyr/zephyr-log/README.md)；上层写记录、装配面只换出口（消费）。
- **表定义 · 方言 · 迁移 · 库身份** —— 定义在 `packages/zephyr/zephyr-rdb`（设计与 README；库身份的口径在它的 README 的「库身份」一节）；持久化实现方引用（消费）。
- **会话 · 轮次 · 闭合边界 · ignorable 事件 · 版本效果 · live 与 cold** —— 定义在 [`dsh-session` 术语表](../packages/agent/dsh-session/.agents/GLOSSARY.md)；
  `session-rdb` 是同一数据面的替换实现（扩展），会话界面与 BFF 只引用（消费），其他域只经契约。
- **编辑 · 撤回 · 派生 · seed · 重放 · 会话管理组 · 归档集（只读引用）** —— 定义在 [`session-rdb` 术语表](../packages/agent-ex/session-rdb/.agents/GLOSSARY.md)；
  会话界面只经端点调用（消费），装配层决定装它还是装默认实现（适配）。
- **会话模式 · 工具说明分组 · 提示词通道** —— 定义在 `packages/agent-ex/session-mode`（模式设计）；会话界面与装配面取值（消费）。
- **可配置沙箱 · 访问规则 · 拒绝项** —— 定义在 `packages/agent-ex/configurable-sandbox`（替换形态设计）；装配面只给规则来源（消费）。
- **存储 hub · domain** —— 定义在 `packages/agent/dsh-storage`（契约面）；持久化实现方与 BFF 引用（消费）。
- **沙箱 · 文件围栏 · 文件系统契约** —— 定义在 `packages/agent/dsh-sandbox` 与 [dsh-fs 的术语与用法](../packages/agent/dsh-fs)；可配置沙箱在它之上叠加规则（扩展），工具行经它执行（消费）。
- **工作区与会话的绑定** —— 定义在 `packages/agent/dsh-workspace`（设计与 README）；会话界面与设置面引用（消费）。
- **桌面形态 · 桌面身份 · 桌面插件 · 壳 · 打包期字段 · 窗口状态 · 桌面用户数据（`userDataDir`）** —— 定义在
  [`zephyr-desktop-bundle` 术语表](../packages/zephyr-desktop/zephyr-desktop-bundle/.agents/GLOSSARY.md)；壳与插件只读，`userDataDir` 由 bundle 一处算出、显式交给壳，
  **不进** `AppEnv`。
- **判据名（面边界 · 上游包唯一化 · 声明未用 · 扩展边界）** —— 定义在 `devpackages/devkit` 与[根规范](./standards/README.md)；各层只说「按 `just audit` 的哪一项」，不重述规则。
- **发布集合 · 发布态 · 只发布态入口 · dist-tag** —— 定义在[根术语表](./GLOSSARY.md)（发布线）；各包按 `private` 与清单分档理解，不另造说法；
  通道与验收见[设计 npm 发布线](./designs/20261118-npm发布线.md)。

`dsh-conversation`（对话域 BFF）是界面扩展：它只引用上面的词，不定义任何领域词。

## 规则

- **词只定义一次**：定义它的包持有；别处要用就链接过去，不复制定义、不换说法。
- **`GLOSSARY.md` 只放术语**：不放规范、不放设计理由、不放实现说明（各自的 home 见[仓库根规则](../AGENTS.md) 的 home 表）。
- **新语言边界**：某个包开始有一套自己的词，就在**那个包**的 `.agents/` 下立表，再在上一节加一条；只有实现、没有自己语言的包不立。
- **上游概念不由本仓定义**：必须提「与上游的关系」时标注「上游概念」并给上游真源（`vendor/deepseek-harness/docs/`，流程见[上游同步技能](./skills/zephyr-upstream-sync/SKILL.md)）；
  本仓的说法是运行模式（mode）、装配清单、装配行、扩展、宿主装配面、工作区配置、部署值。
