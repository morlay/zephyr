# @morlay/session-mode

会话模式：模式是一份数据（人格 + 工具 / 技能 / policy 名单 + 注入开关），按会话在宿主侧收口。
工具说明面（分组推导、常驻签名块、`describe_tool`）与提示词通道也归本包；宿主半、REST 端点、浏览器半三块可分开装。

## 安装

1. `pnpm add @morlay/session-mode`。
2. 浏览器半要 `react`、`zod`；UI 机制与契约从 `@morlay/zephyr-ui` 取，两端共用的形状从 `./endpoint` 取。

## 快速上手

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { provideApiGroups } from "@morlay/zephyr-app";
import { provideSessionMode } from "@morlay/session-mode";

await bootstrapApplication({ providers: [...provideApiGroups(), ...provideSessionMode()] });
```

wire 面是 REST（`@ApiGroup("session-mode", "v1")`，基路径 `/api/session-mode/v1`）：宿主半
`provideSessionMode()`（包根，含端点实现行 `SessionModeEndpointDefault`）要配装配清单里的
`provideApiGroups()`（api-group 的载体：端点行在 `onInit` 里把十条路由挂到 `ApiRouter` 上，没有它装配期报
「没有提供者」）；浏览器半 `provideSessionModeUi()`（`./ui`，经 `SessionModeApi` 的 `apiClient` 调它）。
只做 headless 的部署用 `provideSessionMode(without(SessionModeEndpointDefault))` 剔掉端点行（那时不需要载体）。

## 配置

- **`default`** _string_：缺省模式 id。
- **`modes`** _Record<string, ModeInput>_：模式清单；不写就用自带的那份。
- **`preset`** _string_：本部署唯一的 agent preset id；缺省 `"ptc"`。
- **`languageReminder`** _boolean_：语言提醒的部署默认（缺省 `true`）；模式字段 `languageReminder` 可覆盖。

改一行用 `configure(SessionModeDefault, patch)`。模式清单还可用 `<AppEnv.dataDir>/modes/*.toml` 覆盖；
「应用到会话」是字段级覆盖，落在 `session_mode` 存储域里，按会话一条。

工具说明不汉化上游提示词与工具描述：常驻组的签名与说明、按需组清单随同一条按步消息送达，按需组由 `describe_tool({ group })` 取签名并放行；PTC 的 `tools:sdk` 是常量骨架。
模型输出非中文时，下一步注入一条语言提醒（开关 = 模式字段 `languageReminder` ?? 部署默认）。

## 出口

- **`.`** _包根_：契约与共享形状、默认实现（模式 / 收口 / 通道 / 工具说明 / 语言提醒）、模式源数据、PTC 骨架与 `describe_tool` 渲染、工具分组推导与签名渲染、装配函数。没有 `./groups` 子路径。
- **`./contract`**：契约聚合（模式配置、作用域、`ContextAssembler`、语言提醒、工具组引用）。
- **`./endpoint`**：两端共用的形状、业务错误（`SessionNotFound` / `ModeNotFound` / `SessionModeNotEditable` / `ModeNotDeletable`）与 `session-mode` 组的 REST 契约（`@ApiGroup` / `@ApiRoute`；转出 `./contract`）。
- **`./server`**：宿主端 REST 端点实现 `SessionModeEndpointDefault`。
- **`./ui`**：浏览器半装配、REST 调用面 `SessionModeApi`、读面 store、chip 与面板视图、`locales`。
- **`./testing`**：包内 spec 的夹具（`describe` / `expect` / `test`）。

## 兼容性与要求

1. PTC 由运行时事实触发（模型面工具目录里有 `run_code`），不是模式里的一项开关。
2. 上游版本：`node -p "require('./package.json').engines.dsh"` 给出的范围必须满足。

## 链接

- 维护者看[扩展层规则](../AGENTS.md)；数据面、面板流程与决策在[本包记录树](./.agents/)。
- 许可：[MIT](../../../LICENSE)。
