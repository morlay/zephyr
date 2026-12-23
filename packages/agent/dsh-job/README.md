# @morlay/dsh-job

后台任务注册表：长跑动作在此登记、查询与取消，工具调用之外也有统一出口。

## 安装

```sh
pnpm add @morlay/dsh-job
```

## 快速上手

两半都要装：只装宿主半时模型照样能起后台任务，界面上却没有入口、也没法 kill。

```ts
// 宿主半：注册表 + job_list / job_output / job_kill 三条工具行 + remote.job 的宿主面 + 空闲守卫
import { provideJobServer } from "@morlay/dsh-job/server";

// 浏览器半：端点客户端 + jobs 数据面 + 会话面板的「后台任务」一节
import { provideJobUi } from "@morlay/dsh-job/ui";
```

开发态换树还要按住「job 域忙不忙」：`JobIdleGuard`（包根导出，`provideJobServer()` 已含它；装不装都不影响任务本身）。

## 配置

- **无用户向配置**：注册表行不带 `Config`，任务的登记与取消由 `job_*` 三条工具驱动。
- **装配位置**：注册表在应用根装配；浏览器半排在 `provideConversationUi()` 之后（三行按 `inject` 排成端点客户端 → `jobs` 数据面 → 面板一节）。

## 对外入口

1. `./server`：`provideJobServer()`。
2. `./ui`：`provideJobUi()`。
3. `.`（包根）：宿主侧的行（`JobRegistryDefault` / `JobControllerRow` / `ToolJobs` / `JobIdleGuard`）。
4. `./contract`：`Jobs`（Node 树）与 `JobsClient`（浏览器树）两份契约，两者不会出现在同一个 ctx 上。
5. `./endpoint`：`job` 组的端点形状。

模型面的工具名固定为 `job_list` / `job_output` / `job_kill`。

## 兼容性与要求

- 上游：`dsh >= 0.4.0-alpha.1 < 0.4.1`（`engines`）。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
- 许可：[MIT](../../../LICENSE)。
