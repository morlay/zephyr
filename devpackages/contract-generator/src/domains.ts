// **分域映射**：上游包 → 本仓包。这是「哪个上游面由谁承载」的唯一事实源。
//
// 为什么不能拿 `peerDependencies` 当真相源：它记录的恰恰可能是**错的现状**。实测反例——
// `Subprocess` 契约住在 `dsh-shell`，而 `dsh-sandbox` / `dsh-ptc` / `dsh-conversation` 都从
// `@morlay/dsh-shell` 取它；`peerDependencies` 忠实记录了这个错位，照它生成就会把错误固化。
//
// 这份映射是**人的判断**，判据只校验它自洽：
//   - 每个上游包必须在 `package-exports.json` 里（拼错要报错）；
//   - 每个上游包至少有一个面（`contextServices` 任一非空，或 `hasRemoteFace`），否则映射多余。

import type { Face } from "./faces.ts";

export type { Face };

/** 一个分域条目：上游包由本仓哪个包承载。 */
export interface DomainEntry {
  /** 上游包名（`@deepseek-ai/<pkg>`）。 */
  readonly upstream: string;
  /** 本仓承载它的包名（`@morlay/<pkg>`）。 */
  readonly owner: string;
  /**
   * 生成什么面。缺省按清单推：有 `contextServices` 生成 contract、有 `hasRemoteFace` 生成 endpoint、
   * 有 `SlotMap` 声明生成 slot-definitions（位置定义）。
   * 只在**要覆盖推断**时写（比如某一侧我们决定不承载）。
   */
  readonly faces?: readonly Face[];
  // **注册名不在这里配置**：`@Injectable({ name })` 一律等于 `Context` 的键（见 `renderContract`）。
  /**
   * `Context` 键 → 契约形态（**覆盖**缺省）。
   *
   * 判据是**我们替不替代这个服务面**，不是「上游那个类 abstract 不 abstract」：
   *
   * - `project`（**缺省**）：我们**替它实现**这个面——消费方注入我们的契约、我们提供实现。
   *   逐成员投影 + 覆盖守卫。
   * - `wrap`：上游那个类**要有人 `new`**（`ClientTerminals` 就是），我们只给它一个令牌。
   *   单成员包装，**不写守卫**（包装的是整个实例，成员对不上是必然的）。
   *
   * 为什么不能用 `abstract` 判：`ShellEnvRegistry` 与 `ClientTerminals` **都是具体类**，
   * 但前者要 `project`（`ShellEnv` 契约替代它的服务面）、后者要 `wrap`。同一个事实两种处置，
   * 只能由人写。
   */
  readonly contractShapes?: Readonly<Record<string, "project" | "wrap">>;
  /**
   * `Context` 键 → `wrap` 那一支的包装字段名（`webTerminals` → `terminals`）。
   *
   * **per-key**：一个上游包可能同时有要 `wrap` 和要 `project` 的键
   * （`dsh-api-terminal-controller` 的 `terminalController` 与 `webTerminals`），
   * 一条包级的字段名不够用。写了 `wrap` 却没给字段名 → 校验报错。
   */
  readonly wrappedFields?: Readonly<Record<string, string>>;
  /**
   * **不生成 `*.brand.ts`**（本仓已有等价的手写替代品，或者那个品牌的转出形态不适用）。
   *
   * 缺省按清单推：有 `brandModulePath` / `brandCastFunctions` 就生成。两条例外要写清理由：
   *
   * `dsh-workspace`：上游把 `WorkspaceId` 放在**宿主包根上按值转出**，而契约面被 ui 与扩展层引用——
   * 按值转出会给契约面收一条到宿主根的**运行期边**。本仓的 `src/contract/workspace-id.ts` 就是那条
   * 判断的替代品（带 `isWorkspaceId` 守卫的自有实现）。生成器再出一份 `export { WorkspaceId } from
   * "@deepseek-ai/dsh-workspace"` 就是**两个同名导出来自两个模块**：TS2308。
   */
  readonly noBrand?: true;
  /**
   * **不产 `*.events.ts`**。
   *
   * 用在「事件参数带 `node:` 内置类型」的域：那种事件属宿主面，投影到契约面（两端共用）会让浏览器半
   * 也去引 `node:http`（判据「前后端友好」）。本仓这类事件的消费方都在宿主侧，包根/`server` 自己转出。
   */
  readonly noEvents?: true;
  /**
   * `Context` 键 → **强制退回索引访问形态**的成员名。
   *
   * 用在「抄不到可用签名」的那一类：签名的泛型约束依赖**别的上游包**的 declaration merging，
   * 而我们没有引那个包，裸契约里 `EmptyMap[K]` 不满足约束（TS2344）。判据做不成机械检查——
   * 「这个空接口有没有同包或跨包的合并」要跨包看源码，猜错的代价是误伤一片正常签名
   * （实测按「空接口」一刀切会把 `Storage.mount<K extends keyof StorageForms>` 这类**正确**的泛型
   * 相关性打掉）。所以这一格是人的判断，不是推断。
   */
  readonly indexedAccessMembers?: Readonly<Record<string, readonly string[]>>;
}

/**
 * 分域表（**只写已确认正确的**）。
 *
 * 迁移逐步做：这张表先放已经想清楚的，其余的随迁移补。`Subprocess` 归 `dsh-subprocess`
 * 是用户定的（上游它本来就是独立包，`Context` 键 `subprocess`）。
 */
export const DOMAINS: readonly DomainEntry[] = [
  // @morlay/dsh-agent —— 12 个上游包
  //
  {
    upstream: "@deepseek-ai/dsh-agent",
    owner: "@morlay/dsh-agent",
    // 缺省 PascalCase 会推成 `AgentRequest`——手写版就是它，无需覆盖。此处留空示范：
    // `agents` 用本仓历史名（过渡：R1 改回 `AgentRegistry`）。
  },
  {
    upstream: "@deepseek-ai/dsh-agent-default-model",
    owner: "@morlay/dsh-agent",
    // 本仓历史名（过渡：R1 改回 `AgentDefaultModelConfig`）。
  },
  {
    upstream: "@deepseek-ai/dsh-agent-preset-registry",
    owner: "@morlay/dsh-agent",
    // **不产契约**：`agentPresets` 这条注册名本仓已有实现（`src/agent-presets.stub.ts`，11 成员的裁剪版）。
    // 再生成一个 17 成员的同名服务会压在同一条注册名上（补齐还是销账是待办，不是设计）。端点面不受影响（该包 `hasRemoteFace`）。
    //
    // **重审（20261210，按新判据）理由不成立**：这是「我们有别的实现」+「撞注册名」两条——自定义实现
    // 恰恰要生成契约作依据（17 成员的面就是那个「完备」的判据）。销账方向：生成契约 → 删 stub →
    // 实现改成 `extends AgentPresets`。在此之前这条仍然关着（关面会挡住写盘），但它是**待销账**，不是设计。
  },
  {
    upstream: "@deepseek-ai/dsh-deepseek-llm-api-extensions",
    owner: "@morlay/dsh-agent",
    // 两个 `register*` 的泛型约束依赖 `DeepSeekLlmApiExtensionMap` 的**跨包** declaration merging
    // （合并声明散在 `llm-deepseek` / `session-log-deepseek` 等包里）：裸契约里那张表是空的，
    // `Provider<EmptyMap[K]>` 直接 TS2344。退回 `Parameters<X["m"]>`（与已知那 7 处同形）。
    indexedAccessMembers: { deepseekLlmApiExtensions: ["register", "registerHeader"] },
    // 本仓历史名（过渡：R1 改回 `DeepSeekLlmApiExtensionRegistry`）。
  },
  {
    upstream: "@deepseek-ai/dsh-launch-environment",
    owner: "@morlay/dsh-agent",
    // **不产任何面**：契约/端点都不该有（读面手写在 `contract/_internal/launch-environment.contract.client.ts`）。
    // 不写这一格时 `contextServices` 会推出一份 `launch-environment.contract.ts`，与手写那份**同名类**撞（TS2308），
    // 而它投影出来的是服务——正是下面那条注释说的错形态。
    faces: [],
    // **不产契约**：上游那个键是**值槽**（`interface Context { launchEnvironment?: LaunchEnvironmentSnapshot }`，
    // 清单自己标 `shape: "values"`），不是服务。投影成 `@Injectable({ name: "launchEnvironment" })` 会把
    // 服务实例压在快照槽上——`launchEnvironmentOf(ctx)` 之后取到的就不是快照了。最小读面住 `_internal/`。
    //
    // **重审（20261210，按新判据）成立**：这不是「不做这个领域」，而是「它不是服务面」——值槽要的是
    // `InjectionToken`（纯值那一支）而不是 `abstract class`。等生成器能识别值槽（按可选属性判）后这条可撤，
    // 见本任务回报里对 ② 的可行性结论。
  },
  {
    upstream: "@deepseek-ai/dsh-llm",
    owner: "@morlay/dsh-agent",
    // 本仓历史名（过渡：R1 改回 `LlmRuntime`）。
  },
  { upstream: "@deepseek-ai/dsh-llm-pi-ai", owner: "@morlay/dsh-agent" },
  { upstream: "@deepseek-ai/dsh-mcp-client", owner: "@morlay/dsh-agent" },
  { upstream: "@deepseek-ai/dsh-auxiliary-model", owner: "@morlay/dsh-agent" },
  { upstream: "@deepseek-ai/dsh-mcp-manager", owner: "@morlay/dsh-agent" },
  { upstream: "@deepseek-ai/dsh-mcp-resources", owner: "@morlay/dsh-agent" },
  {
    upstream: "@deepseek-ai/dsh-subagent",
    owner: "@morlay/dsh-agent",
    // 本仓历史名（过渡：R1 改回 `SubagentRuntime`）。
  },
  { upstream: "@deepseek-ai/dsh-system-prompt", owner: "@morlay/dsh-agent" },
  {
    upstream: "@deepseek-ai/dsh-tools",
    owner: "@morlay/dsh-agent",
    // **永久覆盖**（不是过渡）：上游同一个包里 `class ToolsService implements ToolRegistry`——
    // `ToolRegistry` 就是那个「注册表面」的 interface，我们要的就是它；`ToolsService` 带 Service 后缀、
    // 读起来像实现类（例外①，同包 `Xxx` 与 `XxxService` 并存）。
  },
  {
    upstream: "@deepseek-ai/dsh-working-directory",
    owner: "@morlay/dsh-agent",
    // 本仓历史名（过渡：R1 改回 `WorkingDirectoryService`）。
  },
  // @morlay/dsh-agent-loop —— 3 个上游包
  { upstream: "@deepseek-ai/dsh-agent-loop", owner: "@morlay/dsh-agent-loop" },
  { upstream: "@deepseek-ai/dsh-spill", owner: "@morlay/dsh-agent-loop" },
  { upstream: "@deepseek-ai/dsh-tool-subagent", owner: "@morlay/dsh-agent-loop" },
  // @morlay/dsh-agent-team —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-agent-team", owner: "@morlay/dsh-agent-team" },
  // @morlay/dsh-attachment —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-attachment", owner: "@morlay/dsh-attachment" },
  // @morlay/dsh-auth —— 2 个上游包
  {
    upstream: "@deepseek-ai/dsh-authorization",
    owner: "@morlay/dsh-auth",
    // 永久例外①：上游类型名是 `AuthorizationService`——`Service` 后缀是上游的命名习惯，这一面上游永远是服务类，
    // 而本仓 7 个文件按 `Authorization` 引用。**别在 R1 时改回去。**
  },
  {
    upstream: "@deepseek-ai/dsh-deepseek-auth",
    owner: "@morlay/dsh-auth",
    // 永久例外「名字冲突」：本包 `deepseek-auth.service.ts` 直接 `import type { DeepSeekAuth }` 取上游服务类，
    // 契约再叫 `DeepSeekAuth` 会让同一屏里两个同名指代（上游类型 / 本仓令牌）。**别在 R1 时改回去。**
  },
  // @morlay/dsh-command —— 2 个上游包
  // 0.4.0-rc.1：客户端命令的服务面从 `dsh-client-ui-commands` 抽到 `dsh-client-commands`（旧包只剩 UI 行，没有服务面）。
  { upstream: "@deepseek-ai/dsh-client-commands", owner: "@morlay/dsh-command" },
  {
    upstream: "@deepseek-ai/dsh-commands",
    owner: "@morlay/dsh-command",
    // 语义名：`commands` 推成 `Commands` 与「集合」分不开，`CommandRegistry` 表达了「这是注册表」。
    // **例外①**：上游类型名 `CommandRuntime` 的 `Runtime` 后缀读起来像实现类，
    // 而这一面是「谁能登记命令」的注册表 → 换成语义名 `CommandRegistry`（手写版就是它）。
    // **上游词汇分散在两个说明符上**（原先手写在 `_internal/command-entry.ts`，现在收回生成器）：
    // `CommandDescriptor` / `CommandExecution` 在 `/types`（前者本仓按 `CommandEntry`、后者按
    // `CommandExecuteValue` 转出），`CommandInvocation` / `CommandResult` 在包根。
  },
  // @morlay/dsh-compaction —— 2 个上游包
  //
  // `noBrand`：上游的 `CompactionId` 铸造器住在 `src/brand.ts`（**不在任何出口面**），生成器只能退成
  // `export * from "…/src/brand.ts"`——那是契约面收一条到上游源码的运行期边，也正是 `zephyr-faces` 判的
  // 「跨面 re-export」。本仓的值面已经把它转出在包根（`src/compaction.service.ts`），一个事实一个 home，
  // 所以这里不产 brand 文件。
  { upstream: "@deepseek-ai/dsh-compaction", owner: "@morlay/dsh-compaction", noBrand: true },
  { upstream: "@deepseek-ai/dsh-compaction-tool-result-pruner", owner: "@morlay/dsh-compaction" },
  // @morlay/dsh-conversation —— 16 个上游包
  //
  // **一条都不裁剪**：`contextServices` 有什么产什么。
  { upstream: "@deepseek-ai/dsh-client-ui-chat", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-conversation", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-file-actions", owner: "@morlay/dsh-conversation" },
  // 0.4.0-rc.1：输入触发的服务面从 `dsh-client-ui-input-trigger` 抽到 `dsh-client-input-trigger`（旧包只剩 UI 行）。
  { upstream: "@deepseek-ai/dsh-client-input-trigger", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-model-selection", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-session", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-session-status", owner: "@morlay/dsh-conversation" },
  {
    upstream: "@deepseek-ai/dsh-client-ui-sidebar-documentpreview",
    owner: "@morlay/dsh-conversation",
  },
  // 实验包：**两半都归这个域**。client 半是浏览器行的来源（`src/ui/sidechat.provide.ts`），
  // 宿主半是 `sidechat` 这个 Remote 命名空间的实现（`src/server/sidechat.endpoint.ts`）。
  // 上游一个包同时给两面（`sidechat` 这一个 host 服务 + `./remote` 面），所以只写一条、不写 `faces`。
  { upstream: "@deepseek-ai/dsh-client-ui-sidechat", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-tool", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-trajectory", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-workspace", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-file-reference", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-session-reference", owner: "@morlay/dsh-conversation" },
  {
    upstream: "@deepseek-ai/dsh-session-title",
    owner: "@morlay/dsh-conversation",
    // `noBrand`：`SessionTitleProviderId` 的铸造器住上游**包根**（不是 `src/brand.ts` 那种纯模块），
    // 按值转出会给契约面（两端共用）收一条到上游包根的运行期边——浏览器半引一次契约就把整份包根拖进闭包。
    // 本仓的值面在 `@morlay/dsh-conversation` 包根（与 `dsh-compaction` 同一处置）。
    noBrand: true,
    // 本仓历史名（**过渡**）：上游 `dsh-session-title` 里没有裸 `SessionTitle`（`.ts` 全量 grep 零命中，
    // 那个名字是本仓给投影起的别名），所以它不属于「与上游同名」那种永久例外。
    // 消费方 7 处（4 文件 + 1 spec + 2 转出）改回 `SessionTitleService` 后删掉这条。
  },
  { upstream: "@deepseek-ai/dsh-workspace-changes", owner: "@morlay/dsh-conversation" },
  // @morlay/dsh-fs —— 1 个上游包
  {
    upstream: "@deepseek-ai/dsh-fs",
    owner: "@morlay/dsh-fs",
    // 语义名优先：`fs` 推成 `Fs` 太短，`FileSystem` 表达了「这是文件系统面」。
  },
  // @morlay/dsh-job —— 2 个上游包
  { upstream: "@deepseek-ai/dsh-api-job-controller", owner: "@morlay/dsh-job" },
  { upstream: "@deepseek-ai/dsh-jobs", owner: "@morlay/dsh-job" },
  // @morlay/dsh-permission —— 4 个上游包
  { upstream: "@deepseek-ai/dsh-cua", owner: "@morlay/dsh-permission" },
  { upstream: "@deepseek-ai/dsh-permission-presets", owner: "@morlay/dsh-permission" },
  { upstream: "@deepseek-ai/dsh-user-approval", owner: "@morlay/dsh-permission" },
  { upstream: "@deepseek-ai/dsh-user-questions", owner: "@morlay/dsh-permission" },
  // @morlay/dsh-ptc —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-ptc-runtime", owner: "@morlay/dsh-ptc" },
  { upstream: "@deepseek-ai/dsh-tool-registry-ptc", owner: "@morlay/dsh-ptc" },
  // @morlay/dsh-sandbox —— 2 个上游包
  { upstream: "@deepseek-ai/dsh-sandbox", owner: "@morlay/dsh-sandbox" },
  { upstream: "@deepseek-ai/dsh-sandbox-policy", owner: "@morlay/dsh-sandbox" },
  // @morlay/dsh-session —— 7 个上游包
  {
    upstream: "@deepseek-ai/dsh-api-session-controller",
    owner: "@morlay/dsh-session",
    // `search` 的返回是 `RemoteResult<…>`：它展开到 `RemoteFailure`，而 `RemoteFailure` 是
    // `RemoteErrorDetailsMap` 的映射类型——各个上游包都往**包根**
    // `declare module '@deepseek-ai/dsh-typert-protocol'` 上增补错误码。生成器把签名里的类型换到语义出口
    // （`/types`）之后，那些增补看不见了：与实现侧（上游自己从包根 import）**同形不同身份**（TS2322）。
    // 退回 `Parameters<ISessions["search"]>` 就沿用上游那条 import，身份与实现侧一致。
    indexedAccessMembers: { sessions: ["search"] },
    // **上游词汇分散在三个说明符上**（原先手写在 `_internal/index.ts` 末三行，现在收回生成器）：
    // - `default` 是那个包的**插件对象**，本仓按 `SessionControllerPlugin` 转出（改名）；
    // - `SessionFileReferences` / `SessionSkillCatalog` 在包根；
    // - `SkillEntry` 一族在 `/types`。
  },
  {
    upstream: "@deepseek-ai/dsh-session",
    owner: "@morlay/dsh-session",
    // 子路径：9 条全部声明在 `src/types.ts`（`/types` 面；包根也转出）。
  },
  {
    upstream: "@deepseek-ai/dsh-session-projection",
    owner: "@morlay/dsh-session",
    // 上游类型名是 `SessionProjectionRegistry`（`Registry` 后缀读起来像实现类，例外①）。
    // 过渡：本仓历史名。R1（消费端改名）完成后删掉这行，改用上游名。
    // 子路径：前 5 条在包根 `src/index.ts`；`SessionProjectionMap` 在 `/types`。
  },
  {
    upstream: "@deepseek-ai/dsh-session-projection-cache",
    owner: "@morlay/dsh-session",
    // 子路径：`CheckpointIdentity` 声明在 `src/spec.ts`（包根转出）。
  },
  {
    upstream: "@deepseek-ai/dsh-session-query",
    owner: "@morlay/dsh-session",
    // 上游类型名是 `SessionQueryEngine`。
    // 过渡：本仓历史名。R1（消费端改名）完成后删掉这行，改用上游名。
    // 子路径：18 条在 `/types`；`SessionObservation` / `SessionObservationOptions` 在 `src/observation.ts`。
  },
  { upstream: "@deepseek-ai/dsh-session-query-sqlite", owner: "@morlay/dsh-session" },
  // 0.4.0-rc.1 新增：会话全文检索服务面（`ctx.sessionSearch`，流式命中 + 高亮 span）。
  { upstream: "@deepseek-ai/dsh-session-search", owner: "@morlay/dsh-session" },
  // `sessionData` 是上游 0.2.3 新拆出来的一格（`AgentLoopService` 的 `static inject` 里就有它）：
  // 会话数据面的创建/打开入口，由 `session-data-persisted` 那个插件提供。
  { upstream: "@deepseek-ai/dsh-session-data", owner: "@morlay/dsh-session" },
  { upstream: "@deepseek-ai/dsh-token-meter", owner: "@morlay/dsh-session" },
  // @morlay/dsh-session-persistence —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-session-persistence", owner: "@morlay/dsh-session-persistence" },
  // @morlay/dsh-setting —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-api-settings-controller", owner: "@morlay/dsh-setting" },
  // @morlay/dsh-shell —— 3 个上游包
  {
    upstream: "@deepseek-ai/dsh-api-terminal-controller",
    owner: "@morlay/dsh-shell",
    contractShapes: { webTerminals: "wrap" },
    wrappedFields: { webTerminals: "terminals" },
  },
  { upstream: "@deepseek-ai/dsh-shell", owner: "@morlay/dsh-shell" },
  { upstream: "@deepseek-ai/dsh-shell-env", owner: "@morlay/dsh-shell" },
  // @morlay/dsh-skill —— 1 个上游包
  {
    upstream: "@deepseek-ai/dsh-skill",
    owner: "@morlay/dsh-skill",
    // 本仓历史名（**过渡**）：上游 `dsh-skill` 里没有裸 `Skill` 这个类型/类（`.ts` 全量 grep 带词边界的
    // 26 处命中全是注释与字符串，`SkillRegistry` 才是上游的类名），所以不是「与上游同名」那种永久例外。
    // 消费方 8 处（`dsh-skill` 4 + `agent-ex/session-mode` 1 + 3 个 spec）改回 `SkillRegistry` 后删掉这条。
  },
  // @morlay/dsh-storage —— 2 个上游包
  {
    upstream: "@deepseek-ai/dsh-storage",
    owner: "@morlay/dsh-storage",
    // `noBrand`：`storageBackendServiceKey`（令牌工厂，运行期值）已由本仓包根转出（`src/index.ts`），
    // 契约面再转一份就是同一事实两个 home + 一条到上游包根的运行期边。
    noBrand: true,
  },
  { upstream: "@deepseek-ai/dsh-storage-domain", owner: "@morlay/dsh-storage" },
  // @morlay/dsh-subprocess —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-subprocess", owner: "@morlay/dsh-subprocess" },
  // @morlay/dsh-terminal —— 1 个上游包
  //
  // `noBrand`：上游的 `TerminalSessionId` 铸造器住在**包根**（`src/index.ts` 里 `value as TerminalSessionId`，
  // 类型在 `src/types.ts`，而 `./types` 不在包 `exports` 里）——生成器只能退成
  // `export { TerminalSessionId } from "@deepseek-ai/dsh-terminal"`：那是契约面上一条**按值**到上游包根的
  // 运行期边（`just audit` 的「契约 / 端点面上游值边」判的正是它）。本仓的等价替代品是手写的
  // `src/contract/_internal/terminal-session-id.ts`（类型 `import type` + 同形铸造器），与 `dsh-workspace`
  // 的 `WorkspaceId` 同一处置。
  { upstream: "@deepseek-ai/dsh-terminal", owner: "@morlay/dsh-terminal", noBrand: true },
  // @morlay/dsh-timeline —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-timeline", owner: "@morlay/dsh-timeline" },
  // @morlay/dsh-upload —— 1 个上游包
  {
    upstream: "@deepseek-ai/dsh-client-file-upload",
    owner: "@morlay/dsh-upload",
    // **例外②**：上游类型名 `FileUploads` 是复数、与「一堆上传」分不开，
    // 而这一面是「上传的宿主服务」→ 换成 `FileUploadStore`（手写版就是它）。
  },
  // @morlay/dsh-web-access —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-web", owner: "@morlay/dsh-web-access" },
  // @morlay/dsh-workspace —— 4 个上游包
  { upstream: "@deepseek-ai/dsh-api-workspace-controller", owner: "@morlay/dsh-workspace" },
  { upstream: "@deepseek-ai/dsh-api-workspace-files", owner: "@morlay/dsh-workspace" },
  { upstream: "@deepseek-ai/dsh-host-directory-picker", owner: "@morlay/dsh-workspace" },
  {
    upstream: "@deepseek-ai/dsh-workspace",
    owner: "@morlay/dsh-workspace",
    // 上游那个 `WorkspaceId` 是**按值从宿主包根转出**的，契约面不该收那条运行期边；
    // 本仓的自有替代品是 `src/contract/workspace-id.ts`（带守卫）。再生成一份就是 TS2308。
    noBrand: true,
  },
  // @morlay/zephyr-app —— 18 个上游包
  { upstream: "@deepseek-ai/dsh-api-gateway", owner: "@morlay/zephyr-app" },
  // **两侧都要契约**：client 侧 `ClientRemoteAccess` 不是「我们不做这个面」，而是「我们用自定义实现替代了它」——
  // 那正是「生成器定义契约、自定义实现对齐契约」的场景（见 `.agents/adrs/20261221-契约由生成器定义.md`）。
  // 恒放行的 `RemoteAccessDefault` 该 `extends` 这份契约，而不是另立一个手写面。
  { upstream: "@deepseek-ai/dsh-api-remote-access", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-api-remotes", owner: "@morlay/zephyr-app" },
  // `noEvents`：`connection/request` 的载荷是 `node:http` 的 `IncomingMessage` / `ServerResponse`（宿主面），
  // 投影到契约面会让浏览器半引到 `node:http`。这一域的事件只在宿主侧消费。
  { upstream: "@deepseek-ai/dsh-client-connection", owner: "@morlay/zephyr-app", noEvents: true },
  { upstream: "@deepseek-ai/dsh-client-resources", owner: "@morlay/zephyr-app" },
  // **注册名必需**：测试替身 `CredentialsInMemory` 是**非适配行**，按契约 name 注册；无名则注册名从 `credentials`
  // 变成 `zephyr-credential-provider`，按名等待的一方就等不到。
  {
    upstream: "@deepseek-ai/dsh-credentials",
    owner: "@morlay/zephyr-app",
    // `noBrand`：`credentialKey` / `credentialKeyId` / `parseCredentialKey` 是**带校验的函数**（不是纯铸造），
    // 且住上游包根；契约面按值转出会把上游包根拖进浏览器闭包。值面改由本仓包根出。
    noBrand: true,
  },
  // **注册名必需**：上游 `SettingsForms extends Service` 且 `super(ownerContext, 'settings')`，契约按「Service 子类型」
  // 本不写 name；但上游 `dsh-timeline` 等行是按 `ctx.get('settings')` 取这个面的 → 不写 name 就全灭（施工单已定位）。
  { upstream: "@deepseek-ai/dsh-settings", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-typert-protocol", owner: "@morlay/zephyr-app" },
  // @morlay/zephyr-ui —— 10 个上游包（UI 机制与呈现；设计《slots 与 UI 机制归 zephyr-ui》）
  { upstream: "@deepseek-ai/dsh-client-locale", owner: "@morlay/zephyr-ui" },
  { upstream: "@deepseek-ai/dsh-client-shortcuts", owner: "@morlay/zephyr-ui" },
  { upstream: "@deepseek-ai/dsh-client-ui-context-menu", owner: "@morlay/zephyr-ui" },
  { upstream: "@deepseek-ai/dsh-client-ui-file-drag", owner: "@morlay/zephyr-ui" },
  { upstream: "@deepseek-ai/dsh-client-ui-layout", owner: "@morlay/zephyr-ui" },
  { upstream: "@deepseek-ai/dsh-client-ui-renderer", owner: "@morlay/zephyr-ui" },
  { upstream: "@deepseek-ai/dsh-client-ui-responsive", owner: "@morlay/zephyr-ui" },
  // **注册名必需**：本仓的插件分支靠 `faceFromStore(cordis, 契约名)` 命中 store，无名就命中不了（inject 拿到空壳）。
  // `configForms`（`configForms` 键）**先不填**：施工单 T2 说「丢 name 可能是改进」（占位实现不再占住上游名、
  // 真实现才装得进去），要先跑装 `SettingsHost` 的装配 spec 才知道——留着待核。
  { upstream: "@deepseek-ai/dsh-client-ui-settings", owner: "@morlay/zephyr-ui" },
  // **只有位置定义面**：设置页「插件」分节的内置配置插槽（`plugins.item` 等）由本包自建的页面渲染；
  // 上游那一包的 profile 管理宿主面（`pluginSections` / `pluginChanges` / `pluginNavigation` 与
  // `pluginManager/*` 远端）本部署不承载。
  {
    upstream: "@deepseek-ai/dsh-client-ui-plugin-manager",
    owner: "@morlay/zephyr-ui",
    faces: ["slot-definitions"],
  },
  { upstream: "@deepseek-ai/dsh-client-ui-sidebar-right", owner: "@morlay/zephyr-ui" },
  { upstream: "@deepseek-ai/dsh-client-ui-theme", owner: "@morlay/zephyr-ui" },
  // **只有位置定义面**：这几个上游包不声明 `Context` 服务、没有 remote 面，只往 `SlotMap` 里加键。
  // 插槽位置归属按它服务的域走（不按「谁装着它」）。
  { upstream: "@deepseek-ai/dsh-client-ui-approval", owner: "@morlay/dsh-permission" },
  { upstream: "@deepseek-ai/dsh-client-ui-user-questions", owner: "@morlay/dsh-permission" },
  { upstream: "@deepseek-ai/dsh-client-ui-deliverables", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-session-panel", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-sidebar", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-sidebar-files", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-message-quotes", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-subagent", owner: "@morlay/dsh-agent" },
  { upstream: "@deepseek-ai/dsh-client-ui-settings-models", owner: "@morlay/dsh-setting" },
] as const;
/** 本仓 scope（生成物里的包名用它拼）。 */
export const OUR_SCOPE = "@morlay";

/** 一条映射支持的三个面。 */

/**
 * 一个本仓包承载哪些上游包。
 * @param owner - 本仓包名（`@morlay/dsh-shell`）。
 * @returns 上游包条目（按上游包名排序）。
 */
export function upstreamsOf(owner: string): DomainEntry[] {
  return DOMAINS.filter((entry) => entry.owner === owner).sort((left, right) =>
    left.upstream.localeCompare(right.upstream),
  );
}

/**
 * 映射里出现的全部本仓包名（去重、排序）。
 * @returns 本仓包名列表。
 */
export function owners(): string[] {
  return [...new Set(DOMAINS.map((entry) => entry.owner))].sort();
}

/**
 * 本仓包名 → 目录名（`@morlay/dsh-shell` → `dsh-shell`）。
 * @param owner - 本仓包名。
 * @returns 目录名。
 */
export function directoryOf(owner: string): string {
  return owner.startsWith(OUR_SCOPE + "/") ? owner.slice(OUR_SCOPE.length + 1) : owner;
}

/**
 * **不承载契约面的上游包**（有 `contextServices`，但我们明确不做它的契约）。
 *
 * 为什么需要这张表：校验要求「有契约面的上游包必须有 owner」，而这三个是**我们明确不做**的
 * （不是遗漏）。理由写在这里，判据才能区分「漏了」与「不做」。
 *
 * **加进来必须写清理由**，且 `usage` 要能对上：
 *   - `uninstalled` = 上游有、我们没装；
 *   - `superseded` = 我们用自己的实现替代了。
 */
export const UNOWNED: Readonly<Record<string, string>> = {
  "@deepseek-ai/dsh-session-telemetry":
    "未使用（本仓的会话遥测走 @morlay/zephyr-log 的 Logger / Tracer）",
  "@deepseek-ai/dsh-workflow": "未使用——Goal / Workflow 编排链已整条 exclude",
  "@deepseek-ai/dsh-shared-texture": "已由框架层替代（usage=superseded，见 package-exports.json）",
};
