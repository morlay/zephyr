// sandbox 域的包根：行 + 装配模块。
//
// **不聚合 `./contract`**：包根带的是服务实现与装配函数，都拖宿主依赖；消费方要契约只走
// `@morlay/dsh-sandbox/contract`，否则引一次包根就把宿主实现带进前端 bundle。
export * from "./local-sandbox.ts";
export * from "./sandbox.service.ts";
export * from "./sandbox-policy.service.ts";
export * from "./bash-sandbox.service.ts";
export * from "./fs-sandbox.service.ts";
export * from "./fs-observation-policy.service.ts";
// 文件 / 检索两条工具行（`read`/`write`/`edit`、`glob`/`grep`）：它们要沙箱策略，属沙箱域。
export * from "./bash.tool.ts";
export * from "./fs.tool.ts";
export * from "./fs-search.tool.ts";
export { provideFsTools } from "./fs-tools.provide.ts";

// `workspaceFiles` 的宿主面属 workspace 域（`@morlay/dsh-workspace/server`）：沙箱不认识它。
export * from "./sandbox.provide.ts";

// 契约是 `SandboxPolicy`（`Context.sandboxPolicy` 的 PascalCase，走 `./contract`）；上游那个类叫
// `SandboxPolicyService`，按 `Upstream` 后缀从包根转出，只给域内 spec 的 `instanceof` 用——
// 令牌是抽象契约，`instanceof` 判不了它自己（实例是上游那个类）。
export { SandboxPolicyService as SandboxPolicyServiceUpstream } from "@deepseek-ai/dsh-sandbox-policy";
// 上游 `fs-observation-policy` 的插件（观察策略）：归沙箱域。与同名契约 `FsObservationPolicy` 区分开。
export * as FsObservationPolicyPlugin from "@deepseek-ai/dsh-fs-observation-policy";

// 上游沙箱策略的两个**纯函数**（路径归一 `canonicalPath` / 可写根 `writableRoots`）：值是宿主侧用的，
// 契约面只出类型（前端不碰）。所以它们搬到这里——包根是宿主值面。
export { canonicalPath, writableRoots } from "@deepseek-ai/dsh-sandbox";

// **上游词一个都不从包根透出**：全仓 `from "@morlay/dsh-sandbox"` 的消费方只取本包的行与装配函数
// （`SandboxDefault` / `SandboxPolicyDefault` / `FsSandbox` / `BashSandbox` / `LocalSandboxProvider` /
// `LocalSandboxConfig` / `provideSandbox` / `provideFsTools`）；契约（`Sandbox` / `SandboxPolicy`）走
// `@morlay/dsh-sandbox/contract`。要上游词汇（`SANDBOX_MODES` / `setSandboxMode` / `SandboxProvider` …）
// 就直接引上游包。
//
// 为什么不用整包透传（`export * from` 加沙箱上游包名）：它把上游同名符号与本包契约一起摊平，撞名时
// **两边都拿不到**（`FsObservationPolicy` 曾因此运行期是 `undefined`，`ctx.plugin(undefined)` 静默不装）。
