# 等待类工具的嵌套等待计入 `run_code` 的 deadline

状态：未销账（长期债）——等上游给等待类工具开出 deadline 豁免；现在靠补丁 `vendor/patches/ptc-runtime/ptc-runtime-node/wait-tool-exempt-deadline.patch`。
位置：补丁 `vendor/patches/ptc-runtime/ptc-runtime-node/wait-tool-exempt-deadline.patch`（[本地补丁清单](../../patches/README.md) 的 `ptc-runtime/ptc-runtime-node/` 一条）；上游 `vendor/deepseek-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts` 的 `evaluate` 与 `createProcessRpc` 的 `invoke`。

## 现象

上游 `PtcRunSpec.timeoutMs` 是「elapsed deadline, including nested tool and approval waits」：程序里一次 `tools.wait_agent()` 等多久都从 deadline 扣（默认 120s，`maxTimeoutMs` 600s），而 `wait_agent` 最长可等 3600000ms。补丁让 `tools` 命名空间里 `wait_agent`、`ask_user_question` 挂起期间暂停计时，结算（含抛错）后按剩余时间继续；审批（approval）等待不豁免。

## 影响

不打补丁时 `run_code` 里调 `wait_agent` 超过 120s 就被 timeout 砍：程序与等待一起断，只能把长等待拆成多轮。补丁只认白名单里的两个工具名，上游新增或改名的等待类工具仍会被砍（要同步扩白名单）。

## 触发条件

`just vendor sync` 改到 `ptc-runtime/ptc-runtime-node/src/worker.ts`，或上游新增 / 改名等待类工具时（`git apply` 失败或等待又被砍即信号）。

## 销账条件

上游自己给等待类工具的嵌套等待开出 deadline 豁免（或给 `PtcRunSpec` 开暂停语义）时销账：删补丁与 `vendor/steps/build-adaptation.ts` 那一步；此后 `run_code` 里 `wait_agent` 的长等待不再被默认 deadline 砍，且不依赖本仓白名单。

## 不修的理由

等上游：`vendor/` 只读，deadline 的语义由上游 `PtcRunSpec` 与 `worker.ts` 定；本仓能选的只有「不豁免（长等待被砍）」或「打补丁豁免等待类工具」，这次部署要的是后者。
