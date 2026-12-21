# Windows 的 rw 额外授权没有接官方 ACL 预授权

状态：未销账——Windows ACL 方言的 argv 没有承载额外 grant 的入口，`rw` 条目在子进程侧不生效，只告警。
位置：`src/dialects.ts` 的 `DIALECT_CAPABILITIES`（`windows-acl` 的 `allowWrite: false`）与 `extendConfinedArgv` 的 `windows-acl` 分支；告警在 `src/sandbox.service.ts` 的 `degradedRuleWarnings`。

## 现象

`rw` 追加的可写根只在 `ctx.fs` 侧生效；`ctx.sandbox` 的 Windows ACL 方言原样返回官方 argv，官方 ACL 预授权能力没有接进 `confine` 的路径，装配期打一条点名 warn。

## 影响

Windows 上同一份 `sandbox.toml`：工具 `write` 能写进 `rw` 列出的根，受限子进程写不进去——同一条规则两个入口结论不同，用户会把失败归到权限档位。

## 触发条件

1. 宿主平台是 Windows；
2. `sandbox.toml` 的 `access` 里有 `rw` 条目。

## 销账条件

当官方 ACL 预授权能接进 `confine` 的 argv（替换方能为某个路径追加 grant），且 `windows-acl` 的 `allowWrite` 能为真时销账。

## 不修的理由

等上游：预授权的形状在官方 `@deepseek-ai/dsh-sandbox` 的 Windows runner 里（上游只读，`confine(argv, policy)` 是契约、不能扩容）。本仓开发机是 macOS，自造一条 ACL 授权路径既绕开官方 runner，也没有证据可验证（见[如何验证](../standards/HOW_TO_VERIFY.md)的未覆盖 4）。
