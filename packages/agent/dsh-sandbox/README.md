# @morlay/dsh-sandbox

沙箱面：提供者与策略，加上 bash、文件两套受限执行与文件观察策略，给 shell 与 fs 一条共同边界。

## 用法

- 导出：`Sandbox` / `SandboxPolicy` 契约与五条行（`SandboxDefault` 提供者、`SandboxPolicyDefault` 策略、`BashSandbox` bash、`FsSandbox` fs、`FsObservationPolicy` 观察策略），外加三条工具行（`ToolBash` / `ToolFs` / `ToolFsSearch`）。
- 装配：`provideSandbox()`（唯一入口：策略 / 执行器 / 文件系统 / 观察策略 + 三条工具行；Windows 自动剔 `BashSandbox`；只要部分用 `without(实现类)`），在包根。
- `SandboxPolicy.workspaceRoot`（`workspace-write` 的兜底根）不给时取 `AppEnv.defaultWorkingDirectory`；要另给值就 `configure(SandboxPolicyDefault, { workspaceRoot })`。

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
