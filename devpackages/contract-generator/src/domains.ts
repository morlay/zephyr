// **分域映射**：上游包 → 本仓包。这是「哪个上游面由谁承载」的唯一事实源。
//
// 为什么不能拿 `peerDependencies` 当真相源：它记录的恰恰可能是**错的现状**。实测反例——
// `Subprocess` 契约住在 `dsh-shell`，而 `dsh-sandbox` / `dsh-ptc` / `dsh-conversation` 都从
// `@morlay/dsh-shell` 取它；`peerDependencies` 忠实记录了这个错位，照它生成就会把错误固化。
//
// 这份映射是**人的判断**，判据只校验它自洽：
//   - 每个上游包必须在 `package-exports.json` 里（拼错要报错）；
//   - 每个上游包至少有一个面（`contextServices` 任一非空，或 `hasRemoteFace`），否则映射多余。

/**
 * 一条契约面转出：裸名字（包根、一次一行）或**分组**（自带说明符 / 别名）。
 *
 * 分组形态解决的是「上游词汇分散在多个说明符上」：`<包>/types` 与包根各有一半，
 * 而裸名字那形态把说明符强制成包根，于是那类词汇只能手写在 `_internal/` 里兜着
 * （`dsh-session` 的 `SkillEntry` 一族、`dsh-command` 的 `CommandDescriptor` 别名就是这样）。
 *
 * ```
 * "Session"                                        // 包根、普通名（老写法，保持可用）
 * { names: ["default"], aliases: { default: "SessionControllerPlugin" } }  // 包根、default 改名
 * { names: ["SkillEntry"], specifier: "<包>/types" }                        // 语义子路径
 * ```
 */
export type TypeReexportGroup =
  | string
  | {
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
   * 一条转出：裸名字（包根、一次一行）或一条**分组**（自带说明符 / 别名）。
   *
   * 为什么要有分组形态：上游的词汇常分散在**两个说明符**上（`<包>/types` 与包根），
   * 而原来的「名字列表」把说明符强制成包根 —— 于是那种词汇只能手写在 `_internal/` 兜着
   * （`dsh-session` 的 `SkillEntry` 一族、`dsh-command` 的 `CommandDescriptor` 别名）。
   * 按用户的口径「上游有的词汇就该由契约面转出」，那类手写兜必须收回生成器。
   *
   * ```
   * "Session"                                   // 包根、普通名
   * { names: ["default"], aliases: { default: "SessionControllerPlugin" } }  // 包根、default 改名
   * { names: ["SkillEntry"], specifier: "<包>/types" }                       // 语义子路径
   * ```
   *
   * **老写法（裸名字）保持可用**：现有条目一个都不用改，它们本来就是包根。
   */
  /**
   * 该上游包要**转出**的类型（`export type { A, B } from "<上游>"`）。
   *
   * **key 是上游包名**，不是 `Context` 键（`generate.ts`: `domainEntry?.typeReexports?.[entry.name]`）。
   * 同层其他覆盖表（`contractNames` / `eventNames`）按 `Context` 键——**别照着写**。
   * 说明符由生成器**强制成包根**（client 面才加 `/client`），一次只出一行；所以「这个类型住上游哪个子路径」
   * 表达不进声明，只能写在注释里（生成物带 `@generated`，写进生成物下次生成就没了）。
   *
   * 为什么必须显式：契约面是**门面**，门面上摆什么必须是人的意图。自动转出全部类型会摆一堆没人用的。
   * 但漏一个就是编译错（TS2305），而错误发生在**消费方**、离这里很远。
   *
   * 所以有兜底：生成器会读该文件在 **git HEAD** 的内容，把手写版里已有、而这里没声明的转出
   * **一并带出**，并留 `// TODO: 确认是否仍需转出` —— 不会漏，且暴露遗留（那份清单交人决定留不留）。
   * 但兜底只认**同名文件**：生成物换了文件名（类名没被 `contractNames` 覆盖时就会换）就一条也带不出来。
   */
  readonly typeReexports?: Readonly<Record<string, readonly TypeReexportGroup[]>>;
  /**
   * 事件名 → 类名（**覆盖**缺省 PascalCase）。
   *
   * 缺省是事件名的 PascalCase 且**不去复数**（`tools/execute` → `ToolsExecute`），
   * 而手写的类名是 `ToolExecute`（去了 s）——那是自然语言判断，机器不猜，人写例外。
   * 与 `contractNames` / `contractShapes` / `wrappedFields` 同一套手法。
   */
  readonly eventNames?: Readonly<Record<string, string>>;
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
    // 只有与手写版不同的才写 `eventNames`。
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
    // 再生成一个 17 成员的同名服务会压在同一条注册名上；补齐还是销账见债
    // `20261208-agentPresets与上游差六个成员.md`。端点面不受影响（该包 `hasRemoteFace`）。
    //
    // **重审（20261210，按新判据）理由不成立**：这是「我们有别的实现」+「撞注册名」两条——自定义实现
    // 恰恰要生成契约作依据（17 成员的面就是那个「完备」的判据）。销账方向：生成契约 → 删 stub →
    // 实现改成 `extends AgentPresets`。在此之前这条仍然关着（关面会挡住写盘），但它是**待销账**，不是设计。
  },
  {
    upstream: "@deepseek-ai/dsh-deepseek-llm-api-extensions",
    owner: "@morlay/dsh-agent",
    // 本仓历史名（过渡：R1 改回 `DeepSeekLlmApiExtensionRegistry`）。
  },
  {
    upstream: "@deepseek-ai/dsh-launch-environment",
    owner: "@morlay/dsh-agent",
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
    eventNames: {"tools/execute":"ToolExecute","tools/change":"ToolChange"},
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
  { upstream: "@deepseek-ai/dsh-client-ui-commands", owner: "@morlay/dsh-command" },
  {
    upstream: "@deepseek-ai/dsh-commands",
    owner: "@morlay/dsh-command",
    // 语义名：`commands` 推成 `Commands` 与「集合」分不开，`CommandRegistry` 表达了「这是注册表」。
    // **例外①**：上游类型名 `CommandRuntime` 的 `Runtime` 后缀读起来像实现类，
    // 而这一面是「谁能登记命令」的注册表 → 换成语义名 `CommandRegistry`（手写版就是它）。
    // **上游词汇分散在两个说明符上**（原先手写在 `_internal/command-entry.ts`，现在收回生成器）：
    // `CommandDescriptor` / `CommandExecution` 在 `/types`（前者本仓按 `CommandEntry`、后者按
    // `CommandExecuteValue` 转出），`CommandInvocation` / `CommandResult` 在包根。
    typeReexports: {
      "@deepseek-ai/dsh-commands": [
        {
          names: ["CommandDescriptor", "CommandExecution"],
          specifier: "@deepseek-ai/dsh-commands/types",
          aliases: { CommandDescriptor: "CommandEntry", CommandExecution: "CommandExecuteValue" },
        },
        { names: ["CommandInvocation", "CommandResult"] },
      ],
    },
  },
  // @morlay/dsh-compaction —— 2 个上游包
  //
  // `noBrand`：上游的 `CompactionId` 铸造器住在 `src/brand.ts`（**不在任何出口面**），生成器只能退成
  // `export * from "…/src/brand.ts"`——那是契约面收一条到上游源码的运行期边，也正是 `zephyr-faces` 判的
  // 「跨面 re-export」。本仓的值面已经把它转出在包根（`src/compaction.service.ts`），一个事实一个 home，
  // 所以这里不产 brand 文件。
  { upstream: "@deepseek-ai/dsh-compaction", owner: "@morlay/dsh-compaction", noBrand: true },
  { upstream: "@deepseek-ai/dsh-compaction-tool-result-pruner", owner: "@morlay/dsh-compaction" },
  // @morlay/dsh-conversation —— 15 个上游包
  //
  // **一条都不裁剪**：`contextServices` 有什么产什么。
  { upstream: "@deepseek-ai/dsh-client-ui-chat", owner: "@morlay/dsh-conversation" },
  {
    upstream: "@deepseek-ai/dsh-client-ui-conversation",
    owner: "@morlay/dsh-conversation",
  },
  { upstream: "@deepseek-ai/dsh-client-ui-file-actions", owner: "@morlay/dsh-conversation" },
  {
    upstream: "@deepseek-ai/dsh-client-ui-input-trigger",
    owner: "@morlay/dsh-conversation",
  },
  { upstream: "@deepseek-ai/dsh-client-ui-model-selection", owner: "@morlay/dsh-conversation" },
  {
    upstream: "@deepseek-ai/dsh-client-ui-session",
    owner: "@morlay/dsh-conversation",
  },
  { upstream: "@deepseek-ai/dsh-client-ui-session-status", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-sidebar-documentpreview", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-tool", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-client-ui-trajectory", owner: "@morlay/dsh-conversation" },
  {
    upstream: "@deepseek-ai/dsh-client-ui-workspace",
    owner: "@morlay/dsh-conversation",
  },
  { upstream: "@deepseek-ai/dsh-file-reference", owner: "@morlay/dsh-conversation" },
  { upstream: "@deepseek-ai/dsh-session-reference", owner: "@morlay/dsh-conversation" },
  {
    upstream: "@deepseek-ai/dsh-session-title",
    owner: "@morlay/dsh-conversation",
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
    eventNames: {
      "fs/write-intent": "FsWriteIntentEvent",
      "fs/edit-intent": "FsEditIntentEvent",
      "fs/delete-intent": "FsDeleteIntentEvent",
    },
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
    // **上游词汇分散在三个说明符上**（原先手写在 `_internal/index.ts` 末三行，现在收回生成器）：
    // - `default` 是那个包的**插件对象**，本仓按 `SessionControllerPlugin` 转出（改名）；
    // - `SessionFileReferences` / `SessionSkillCatalog` 在包根；
    // - `SkillEntry` 一族在 `/types`。
    typeReexports: {
      "@deepseek-ai/dsh-api-session-controller": [
        { names: ["default"], aliases: { default: "SessionControllerPlugin" } },
        { names: ["SessionFileReferences", "SessionSkillCatalog"] },
        {
          names: ["SkillEntry", "SkillListRequest", "SkillListValue"],
          specifier: "@deepseek-ai/dsh-api-session-controller/types",
        },
      ],
    },
  },
  {
    upstream: "@deepseek-ai/dsh-session",
    owner: "@morlay/dsh-session",
    eventNames: {"session/created":"SessionCreated","session/event":"SessionEventAppended","session/flush":"SessionFlush","session/disposed":"SessionDisposed"},
    // 子路径：9 条全部声明在 `src/types.ts`（`/types` 面；包根也转出）。
    typeReexports: {
      // **`Session` 在列**：`dsh-sandbox` 的 `sandbox-policy-service.contract.ts:6` 与 `dsh-compaction` 的
      // `compaction.events.ts:4` 都从本仓契约面取它（原先手写在 `_internal/index.ts:19`，缺这条就是断链）。
      "@deepseek-ai/dsh-session": ["Session","AgentCancelCause","SessionEvent","SessionEventMap","SessionEventType","SessionHeader","SessionSeqCursor","SurfaceEvent","SurfaceEventType","SurfaceOp"],
    },
  },
  {
    upstream: "@deepseek-ai/dsh-session-projection",
    owner: "@morlay/dsh-session",
    // 上游类型名是 `SessionProjectionRegistry`（`Registry` 后缀读起来像实现类，例外①）。
    // 过渡：本仓历史名。R1（消费端改名）完成后删掉这行，改用上游名。
    // 子路径：前 5 条在包根 `src/index.ts`；`SessionProjectionMap` 在 `/types`。
    typeReexports: {
      "@deepseek-ai/dsh-session-projection": ["ProjectionCheckpoint","ProjectionCheckpointRow","ProjectionHandle","ProjectionKeySelection","ProjectionSnapshot","SessionProjectionMap"],
    },
  },
  {
    upstream: "@deepseek-ai/dsh-session-projection-cache",
    owner: "@morlay/dsh-session",
    // 子路径：`CheckpointIdentity` 声明在 `src/spec.ts`（包根转出）。
    typeReexports: { "@deepseek-ai/dsh-session-projection-cache": ["CheckpointIdentity"] },
  },
  {
    upstream: "@deepseek-ai/dsh-session-query",
    owner: "@morlay/dsh-session",
    // 上游类型名是 `SessionQueryEngine`。
    // 过渡：本仓历史名。R1（消费端改名）完成后删掉这行，改用上游名。
    // 子路径：18 条在 `/types`；`SessionObservation` / `SessionObservationOptions` 在 `src/observation.ts`。
    typeReexports: {
      "@deepseek-ai/dsh-session-query": ["SessionEventReadRequest","SessionEventRecord","SessionEventResultFilter","SessionEventSearchDocument","SessionEventSearchPage","SessionEventTraceObservation","SessionEventWindow","SessionLineageTrace","SessionListMetadata","SessionLogSnapshot","SessionObservation","SessionObservationOptions","SessionRecord","SessionResultFilter","SessionResultRange","SessionSearchHit","SessionSearchPage","SessionSurfaceSnapshot","SessionTitleObservation","SessionTitleObservationResult"],
    },
  },
  { upstream: "@deepseek-ai/dsh-session-query-sqlite", owner: "@morlay/dsh-session" },
  { upstream: "@deepseek-ai/dsh-token-meter", owner: "@morlay/dsh-session" },
  // @morlay/dsh-session-persistence —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-session-persistence", owner: "@morlay/dsh-session-persistence" },
  // @morlay/dsh-setting —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-api-settings-controller", owner: "@morlay/dsh-setting" },
  // @morlay/dsh-shell —— 3 个上游包
  { upstream: "@deepseek-ai/dsh-api-terminal-controller", owner: "@morlay/dsh-shell", contractShapes: {"webTerminals":"wrap"}, wrappedFields: {"webTerminals":"terminals"}, },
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
  { upstream: "@deepseek-ai/dsh-storage", owner: "@morlay/dsh-storage" },
  { upstream: "@deepseek-ai/dsh-storage-domain", owner: "@morlay/dsh-storage" },
  // @morlay/dsh-subprocess —— 1 个上游包
  { upstream: "@deepseek-ai/dsh-subprocess", owner: "@morlay/dsh-subprocess" },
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
  // 那正是「生成器定义契约、自定义实现对齐契约」的场景（见 `designs/20261210-生成器定义契约自定义实现对齐契约.md`）。
  // 恒放行的 `RemoteAccessDefault` 该 `extends` 这份契约，而不是另立一个手写面。
  { upstream: "@deepseek-ai/dsh-api-remote-access", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-api-remotes", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-connection", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-locale", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-resources", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-shortcuts", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-ui-context-menu", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-ui-file-drag", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-ui-layout", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-ui-renderer", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-ui-responsive", owner: "@morlay/zephyr-app" },
  // **注册名必需**：本仓的插件分支靠 `faceFromStore(cordis, 契约名)` 命中 store，无名就命中不了（inject 拿到空壳）。
  // `configForms`（`configForms` 键）**先不填**：施工单 T2 说「丢 name 可能是改进」（占位实现不再占住上游名、
  // 真实现才装得进去），要先跑装 `SettingsHost` 的装配 spec 才知道——留着待核。
  { upstream: "@deepseek-ai/dsh-client-ui-settings", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-ui-sidebar-right", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-client-ui-theme", owner: "@morlay/zephyr-app" },
  // **注册名必需**：测试替身 `CredentialsInMemory` 是**非适配行**，按契约 name 注册；无名则注册名从 `credentials`
  // 变成 `zephyr-credential-provider`，按名等待的一方就等不到。
  { upstream: "@deepseek-ai/dsh-credentials", owner: "@morlay/zephyr-app" },
  // **注册名必需**：上游 `SettingsForms extends Service` 且 `super(ownerContext, 'settings')`，契约按「Service 子类型」
  // 本不写 name；但上游 `dsh-timeline` 等行是按 `ctx.get('settings')` 取这个面的 → 不写 name 就全灭（施工单已定位）。
  { upstream: "@deepseek-ai/dsh-settings", owner: "@morlay/zephyr-app" },
  { upstream: "@deepseek-ai/dsh-typert-protocol", owner: "@morlay/zephyr-app" },
] as const;
/** 本仓 scope（生成物里的包名用它拼）。 */
export const OUR_SCOPE = "@morlay";

/** 一条映射支持的三个面。 */
export type Face = "contract" | "contract-client" | "endpoint";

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
  "@deepseek-ai/dsh-session-telemetry": "未使用（本仓的会话遥测走自己的 otel-logger 面）",
  "@deepseek-ai/dsh-workflow": "未使用——Goal / Workflow 编排链已整条 exclude",
  "@deepseek-ai/dsh-shared-texture": "已由框架层替代（usage=superseded，见 package-exports.json）",
};
