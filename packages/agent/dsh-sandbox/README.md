# @morlay/dsh-sandbox

沙箱面：提供者与策略，加上 bash、文件两套受限执行与文件观察策略，给 shell 与 fs 一条共同边界。

## 用法

- 导出：`Sandbox` / `SandboxPolicy` 契约与五个行（提供者、策略、bash、fs、观察策略）。
- 装配：`provideSandbox` 与 `provideFsTools`（包根）。
- `SandboxPolicy.workspaceRoot`（`workspace-write` 的兜底根）不给时取 `AppEnv.defaultWorkingDirectory`；要另给值就 `configure(SandboxPolicyDefault, { workspaceRoot })`。

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
