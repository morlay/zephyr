# @morlay/dsh-permission

权限三面：权限预设、用户批准、用户提问——决定一次调用能不能放行、要不要问人。

## 安装

```sh
pnpm add @morlay/dsh-permission
```

## 快速上手

```ts
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { PermissionDefault } from "@morlay/dsh-permission";
import { providePermission } from "@morlay/dsh-permission/server";

await bootstrapApplication({
  providers: [...providePermission()], // 默认档位 workspace-write；含 ToolAskUser（ask_user_question）
});
```

换档位：`providePermission(configure(PermissionDefault, { defaultPreset: mode }))`，`mode` 取 `read-only` / `workspace-write` / `danger-full-access`。

## 配置

- **`permission.defaultPreset`** _设置命名空间里的字符串_：用户在设置页改过的档位落在 `<dataDir>/settings.toml`，**下一次启动**生效；当前会话里切换走 `/permission` 命令。
- **默认档位** _装配值_：`providePermission()` 给 `workspace-write`；`providePermission(configure(PermissionDefault, { defaultPreset: mode }))` 给的值是装配层默认，不写进设置文档。
- **提问的应答者** _事件监听者_：`userQuestions` 队列按 Agent-scoped 事件问，应答者可以是浏览器行（`ui-user-questions/client`），也可以是宿主进程里的 `ctx.on`；有事件源但暂时没有客户端时调用会挂起、等客户端连上补发，完全没有应答者时才立刻报 `NO_PROVIDER`。没有浏览器的装配不挂转发事件源（`provideApiGateway(without(RemoteEventsSource))`），因此直接报 `NO_PROVIDER`。
- **阻塞超时** _上游默认_：请求带 `timeoutMs` 时由 Host 起倒计时，前端经 `userQuestions/watchTimeout` 看剩余时间、`userQuestions/holdTimeout` 关掉它（倒计时归零即按 `ASK_TIMED_OUT` 结束）。

## 对外入口

1. `.`（包根）：三个宿主契约与默认实现（`PermissionPresets` / `Approval` / `UserQuestions` / `PermissionDefault`）、`PermissionMode` 与 `ToolAskUser`。
2. `./server`：`providePermission(…features)` 与宿主行（`ToolAskUser`、`UserQuestionsEndpointDefault` / `PermissionPresetsEndpointDefault` / `CuaAccessEndpointRow`）。
3. `./endpoint`：三组远端身份——`permissionPresets` / `userQuestions` / `cuaAccess`；浏览器半只从这里取。
4. `./contract`：契约面。

浏览器半不在本包：批准 / 提问 / 权限面板的界面行在 `@morlay/dsh-conversation/ui`。包根带三个宿主服务，前端不要引包根。

## 兼容性与要求

- 上游：`dsh >= 0.4.0-alpha.1 < 0.4.1`（`engines`）。
- `cuaAccess` 组只做「有行 + 显式报错」：本仓没装上游 `@deepseek-ai/dsh-cua`，浏览器调到它会拿到指名道姓的错误，而不是没人应答的 404。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
- 许可：[MIT](../../../LICENSE)。
