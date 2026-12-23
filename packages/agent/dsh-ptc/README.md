# @morlay/dsh-ptc

PTC（programmatic tool calls，程序化工具调用）：模型写一段程序、程序里调工具这条路的执行面。

## 安装

```sh
pnpm add @morlay/dsh-ptc
```

## 快速上手

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { providePtc } from "@morlay/dsh-ptc";

await bootstrapApplication({ providers: [...providePtc()] });
```

运行时（`ptcRuntime`）与执行器（把模型面收成 `run_code` 的那一行）缺一不可，`providePtc()` 一次给全两行。

## 配置

- **一个 scope 只能有一个根工具注册表** _上游约束_：它把模型面收成 `run_code` 一条、注册 `tools:sdk` 那段 system 骨架；同一 scope 上装第二个直接抛 `Only one root tool registry may be installed in each scope`。
- **依赖** _按名字给_：运行时行要 `Fs` / `Subprocess` / `Sandbox` / `SandboxPolicy`，执行器行要 `Tools` / `SystemPrompt` / `PtcRuntime`；装配面把这些域排在前面。
- **生效检查**：只装运行时不报错，只是模型面还是普通工具清单；`run_code` 一跑报 `requires a PTC runtime` 就说明执行器那一行没装。

## 对外入口

1. `.`（包根）：`providePtc(…features)`、运行时行 `PtcRuntimeDefault`、执行器行 `ToolExecutorPtc`，以及上游 `@deepseek-ai/dsh-tool-registry-ptc` 的 `apply` / `jsonSchemaToTs`。
2. `./contract`：契约面（`PtcRuntime`）。
3. 模型面工具：`run_code`。

## 兼容性与要求

- 上游：`dsh >= 0.4.0-alpha.1 < 0.4.1`（`engines`）；`run_code` 的描述由上游执行器构造，只有英文。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
- 许可：[MIT](../../../LICENSE)。
