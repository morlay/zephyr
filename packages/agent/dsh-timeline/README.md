# @morlay/dsh-timeline

上游实验包 `@deepseek-ai/dsh-timeline`（任务树 / 进度条 / 定时报告）的两条装配行：宿主半产工具、命令、投影、报告，
浏览器半产右栏页签、输入区 dock 与工具卡。

## 安装

```sh
pnpm add @morlay/dsh-timeline
```

## 快速上手

```ts
import { provideTimeline } from "@morlay/dsh-timeline"; // 宿主半
import { provideTimelineUi } from "@morlay/dsh-timeline/ui"; // 浏览器半
```

两半都是 `fromCordis(上游插件)` 的适配行，不发布服务：装上去的产出全是副作用。

## 配置

- **不加 `configure`**：配置走上游 `Config` 的 schema 默认值（`fromCordis` 用 `Config({})` 规范化）。
- **宿主半按名字给的依赖**：`agents` / `sessions` / `sessionProjections` / `tools` / `llm` / `systemPrompt`；浏览器半七个：`slots` / `locale` / `sidebarRightTabs` / `sidebarRight` / `configForms` / `connection` / `sessions`。缺谁在装配期点名。

## 对外入口

1. `.`：`provideTimeline()` 与 `TimelineDefault`。
2. `./ui`：`provideTimelineUi()` 与 `TimelineUi`。
3. `./contract`：契约面。
4. 模型面工具：`timeline_tree` / `timeline_tasks` / `timeline_pull` / `timeline_read` / `timeline_reply`；命令 `timeline`；右栏页签 kind `timeline`。

## 兼容性与要求

- 上游：`dsh >= 0.4.0-alpha.1 < 0.4.1`（`engines`）；`@deepseek-ai/dsh-timeline` 在 `packages/experimental/`，发布不等于提升，没有稳定性承诺。
- 本部署不提供插件市场，所以 timeline 的设置表单无处可挂、恒 `unavailable`，`autoOpenSidebar` 不会触发；右栏页签 / 输入区 dock / 工具卡都在。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、构建与记录在哪。
- 许可：[MIT](../../../LICENSE)。
