# 包内测试不装别的域的真行，用最小面替身

状态：已采纳——`dsh-shell` 的 `terminal-endpoints` 用例按这条改成替身；`pnpm -r --filter './packages/*/*' exec node -e 0` 不再判环。
背景：`pnpm -r … exec` 按 workspace 依赖图给每个包排 `#node` 任务，而那张图**含 `devDependencies`**（它要按 workspace 拓扑跑脚本，dev 与 prod 不区分）。
于是「生产依赖 A→B」+「B 的测试里装了 A 的真行（B 的 devDependencies→A）」就是双向边，pnpm 判 `ERR_PNPM_TASK_CYCLE` 并拒跑整个递归；
递归零产出之后，汇总器读到空输入，判据报「没跑起来」（这条兜底是对的：空输入不许当全绿）。

## 决定

包内测试**不装别的域的真行**：用本包自己的令牌 + 一行「按上游服务名发布」的 provider 造最小面替身，不引入反向依赖。

## 考虑过的选项

1. **把那条边从 `dependencies` / `peerDependencies` 挪进 `devDependencies`**：否。边还在图里——`@morlay/dsh-sandbox` 本来就只在 `dsh-shell` 的 `devDependencies`，环照样成立。
2. **`ignoreWorkspaceCycles: true`**：否。那会让**所有** `pnpm -r`（含 `just test`）都无视环，为一个判据把全局门禁降级。
3. **给审计命令加 `--no-sort`**：否。只对「扫描彼此独立」的调用成立，把环留在别处照样会炸。

## 后果

1. **实例**：`packages/agent/dsh-shell/src/ui/__tests__/terminal-endpoints.spec.ts` 的 `FakeSandboxPolicy` / `FakeWorkingDirectory`（空面）+ `PublishExecutionFaces`（`onInit` 里 `ctx[rootContextKey].provide('sandboxPolicy' | 'workingDirectory', …)`）。依据：上游 `TerminalController.execution()` 只做存在性检查，该 spec 不开终端。
2. **`publishingTo()` 不能连用两次**：生成的类名固定是 `service-name-publisher`，第二次注册直接抛 `service "service-name-publisher" has been registered`；要发布多个名字就自己写一条发布行。定位：`packages/zephyr/zephyr-app/src/testing/publish-service-name.ts`。
3. **发现下一个实例**：`pnpm -r --filter './packages/*/*' exec node -e 0`，判环时立刻红。任何「包内测试 import 了会反向依赖本包的域」都是同一类。
4. **放弃的东西**：包内用例不再顺带覆盖别的域的真实实现——跨域行为要在该域自己的用例里判。

## 判据

1. 递归不判环：`pnpm -r --filter './packages/*/*' exec node -e 0` 退出 0。
2. 那条用例仍然判它该判的：`pnpm exec vitest run packages/agent/dsh-shell` 的 `terminal-endpoints.spec.ts`。
