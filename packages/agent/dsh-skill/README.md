# @morlay/dsh-skill

技能注册表与文件系统技能来源：把「技能」变成可被发现、可注入目录的一等对象。

## 用法

- 导出：`Skills` 契约（走 `@morlay/dsh-skill/contract`）与 `SkillDefault`（注册表）、`SkillFilesystem`（文件系统来源）、`ToolSkill`（`skill` 工具行）。
- 装配：`provideSkill()`（注册表 + `skill` 工具行 + `skills` 组的适配行与端点行 + 文件系统来源）在 `./server`（真机装 `provideApiSession()` 时用 `provideSkill(without(SkillCatalogRow))`）；`provideSkillUi()` 在 `./ui`。
- 浏览器半：`@morlay/dsh-skill/ui` 的 `SkillSlots`（输入区 `/` 的技能源、会话里的技能行、右侧技能面板）。

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
