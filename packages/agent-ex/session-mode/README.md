# @morlay/session-mode

会话模式：模式是一份数据（人格 + 工具 / 技能 / policy 名单 + 注入开关），按会话在宿主侧收口。
工具说明分组、提示词通道与子代理文案也归本包；宿主半、wire 端点、浏览器半三块可分开装。

## 安装

1. `pnpm add @morlay/session-mode`。
2. 浏览器半要 `react`、`zod` 与 `@deepseek-ai/dsh-client-ui-slots`；两端共用的形状从 `./endpoint` 取。

## 快速上手

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { provideSessionMode } from "@morlay/session-mode";

await bootstrapApplication({ providers: [...provideSessionMode()] });
```

三块分开装：宿主半 `provideSessionMode()`（包根）、wire 端点 `provideSessionModeEndpoints()`（包根），
端点要落到 wire 上靠装配清单里的 `provideRemoteGroups()`；浏览器半 `provideSessionModeUi()`（`./ui`）。

## 配置

- **`default`** _string_：缺省模式 id。
- **`modes`** _Record<string, ModeInput>_：模式清单；不写就用自带的那份。
- **`preset`** _string_：本部署唯一的 agent preset id；缺省 `"ptc"`。

改一行用 `configure(SessionModeDefault, patch)`；`configure(SubagentGuidance, { localizedReturnGuidancePresets })`
只把子代理文案收窄到名单内的会话。模式清单还可用 `<AppEnv.dataDir>/modes/*.toml` 覆盖；
「应用到会话」是字段级覆盖，落在 `session_mode` 存储域里，按会话一条。

## 出口

- **`.`** _包根_：契约与共享形状、默认实现（模式 / 收口 / 通道 / 工具说明 / 子代理文案）、模式源数据、PTC 纯函数、工具分组表（`TOOL_GROUPS` / `SHORT_TOOL_DESCRIPTIONS` / `groupOfTool` / `groupSkillBody`）、装配函数。没有 `./groups` 子路径。
- **`./contract`**：契约聚合（模式配置、作用域、`ContextAssembler`、工具组引用）。
- **`./endpoint`**：两端共用的形状与 `sessionMode` 组契约（转出 `./contract`）。
- **`./server`**：宿主端端点实现 `SessionModeEndpointDefault`。
- **`./ui`**：浏览器半装配、chip 与面板视图、`locales`。
- **`./testing`**：包内 spec 的夹具（`describe` / `expect` / `test`）。

## 兼容性与要求

1. PTC 由运行时事实触发（模型面工具目录里有 `run_code`），不是模式里的一项开关。
2. 上游版本：`node -p "require('./package.json').engines.dsh"` 给出的范围必须满足。

## 链接

- 维护者看[扩展层规则](../AGENTS.md)；数据面、面板流程与决策在[本包记录树](./.agents/)。
- 许可：[MIT](../../../LICENSE)。
