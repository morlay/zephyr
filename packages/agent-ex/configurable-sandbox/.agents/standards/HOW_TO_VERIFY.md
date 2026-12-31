# 如何验证

通用规则（证据矩阵、失败处理、发布纪律）见根[如何验证](../../../../../.agents/standards/HOW_TO_VERIFY.md)；这里只写本包的落点、环境门控与未覆盖。判据的措辞在记录里（[规则面与平台降级](../designs/20260929-可配置沙箱的规则面与平台降级.md)、[配置来源与替换形态](../designs/20261106-配置来源与替换形态.md)），这里不复制。

命令入口：`pnpm exec vitest run packages/agent-ex/configurable-sandbox`（整包 spec 全绿；文件与用例数会漂，不写死）、`pnpm exec oxlint packages/agent-ex/configurable-sandbox`。

## 落点（`src/__tests__/`）

1. `config-surface.spec.ts`：`sandbox.toml` 的读取与退化。
2. `default-config.spec.ts`：首次启动写默认 `sandbox.toml`（本机路径 / `XDG_*` 回退 / `HOME` 缺失 / 已存在不动）。
3. `rules.spec.ts`：规则语义与命中优先级。
4. `dialects.spec.ts`：四种方言的 argv 形状、能力表与装配期告警文案。
5. `containment.spec.ts`：路径包含判定。
6. `policy-text.spec.ts`：两段运行时策略文本。
7. `runtime-contexts.spec.ts`：运行时文本的接管时机。
8. `file-system.spec.ts`：`ctx.fs` 侧的规则端到端。
9. `assembly.spec.ts`：装配面（替换官方两行）与运行期跳过告警。
10. `bwrap-linux.spec.ts`：Linux 真 `bwrap` 集成用例（挂载覆盖顺序、`/dev` 设备 `rw` / `r-` / `--`、进程符号链接与 `hostPid` PID namespace 共享；非 Linux 或嵌套沙箱禁用 user namespace 时自动跳过）。
11. `support/`：测试替身——`fake-sandbox-file.ts`（`SandboxFile` 的假件，用例不碰真实 `$DSH_HOME`）、`policy.ts`（真 `SandboxPolicy`）、`recording-logger.ts`（`Logger` 的记录替身）。

## 未覆盖（有明确原因）

1. **bwrap / Landlock / Windows ACL 的真机行为**：本机是 macOS；argv 形状由 `dialects.spec.ts` 断言，「内核真的照它执行」没有证据（参数顺序的假设记在[债 20261214](../debts/20261214-bwrap参数顺序未实测.md)）。
2. **Seatbelt 真机执行**：没有 `sandbox-exec` 的 e2e 用例（那类探针在嵌套沙箱里会被内核拒绝）；改规则后在未被沙箱包住的 macOS shell 里手工跑一次，结果记在评审说明里。
3. **本行晚挂载时覆盖既有 agent**：`SandboxRuntimeContexts` 的 `existingAgents` 路径没有真装配用例。
4. **`rw` 在 Windows 上的额外授权**：官方 ACL 能力有预授权路径，本包只告警不用它（记在[债：Windows 的 rw 额外授权没有接官方 ACL 预授权](../debts/20261221-Windows的rw额外授权没有接官方ACL预授权.md)）。
