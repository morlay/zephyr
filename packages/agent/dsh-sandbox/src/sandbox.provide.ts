import { type SandboxMode } from "@deepseek-ai/dsh-sandbox";
import {
  configure,
  provide,
  without,
  type ProviderEntry,
  type ProviderFeature,
  type ProviderList,
} from "@morlay/zephyr";
import { BashSandbox } from "./bash-sandbox.service.ts";
import { FsObservationPolicy } from "./fs-observation-policy.service.ts";
import { FsSandbox } from "./fs-sandbox.service.ts";
import { SandboxPolicyDefault } from "./sandbox-policy.service.ts";
import { SandboxDefault } from "./sandbox.service.ts";
import { ToolBash } from "./bash.tool.ts";
import { ToolFs } from "./fs.tool.ts";
import { ToolFsSearch } from "./fs-search.tool.ts";

const BASH_TIMEOUT_MS = 60_000;

/** 只定**模式**：兜底根（`workspaceRoot`）由 `SandboxPolicyDefault` 在装配期从 `AppEnv` 取。 */
const MODE_DEFAULTS: { readonly mode: SandboxMode } = { mode: "workspace-write" };

// 顺序即装配顺序：`BashSandbox` 的宿主行在 apply 期就按名字读 `sandboxPolicy`，策略行必须在前，
// 否则权限预设会以「mounted bash executor does not confine」拒绝启动。
//
// 配置一律走 `configure`（`provide` 的第二个参数），不写进条目：`Config` 的类型只在 `configure` 的
// patch 上推导，`{ provide, config }` 那条路会把字面量放宽、拼错字段也不报。
const ROWS: ProviderEntry[] = [
  SandboxDefault,
  SandboxPolicyDefault,
  BashSandbox,
  FsSandbox,
  FsObservationPolicy,
  // 文件与检索三条工具行（`read`/`write`/`edit`、`glob`/`grep`）：同属沙箱域，读上面的策略行。
  ToolBash,
  ToolFs,
  ToolFsSearch,
];

const base = provide(ROWS, [
  configure(SandboxPolicyDefault, MODE_DEFAULTS),
  configure(BashSandbox, { timeoutMs: BASH_TIMEOUT_MS }),
  // 上游**必填**的部署选择（超上限是否抽样）：取 `false`（截断即如实报告），与上游 `base` / `web-app` 补丁一致。
  configure(ToolFsSearch, { sampleOverCapGlobResults: false }),
]);

/**
 * 沙箱的**唯一装配入口**：策略 / 执行器 / 文件系统 / 观察策略 + 三条工具行。
 *
 * 模式与根都有默认（`workspace-write` + `AppEnv.defaultWorkingDirectory`）：装配面要换就
 * `provideSandbox(configure(SandboxPolicyDefault, { mode, workspaceRoot }))`；模块作用域不读环境变量。
 *
 * Windows 没有沙箱 runner：`bash` 那一行在那边自动剔掉（装配面仍可自行 `configure` 它）。
 */
export const provideSandbox = (...features: ProviderFeature[]): ProviderList =>
  base(...(process.platform === "win32" ? [without(BashSandbox), ...features] : features));
