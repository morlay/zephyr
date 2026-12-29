// 装配面：**只认 provider 清单**。
//
// 这里只有三样东西：
//   1. **部署值**：`AppEnv`（数据根 / 起始目录 / 装配根）——由启动器给，行自己 inject 它取值；
//   2. **装配选择**：换实现 / 换后端 / 剔一行，一律 `provideXxx(without(...))` / `configure(实现类, {…})`；
//   3. **清单本身**：每组一个域，`customProvidersOf()` 里只出现一次。
//
// 顺序说明：清单顺序只是**同层基准**，依赖边由 `inject` 与适配行的上游 `inject`（`kUpstreamInjects`）排序；
// 只有「上游按名字读、我们又给不出注入声明」的少数几处才真靠这里的位置（都在对应注释里点名）。
//
// 开发态 / 生产态的行**不在这里**：形态由启动器注入（`zephyr dev` 叠 `devProviders()`，build 把
// `productionProviders()` 写进 `bootstrap.mjs`）。装配面也**不写补洞行**：客户端会调而宿主没有的端点，
// 缺什么就把那个域整装起来。
import { configure, without, type ProviderEntry } from "@morlay/zephyr";

import { AppEnvDefault, provideAppEnv, provideFrameworkHost } from "@morlay/zephyr-app";
import { LlmPiAi, provideLlmProviders } from "@morlay/dsh-agent";
import { provideAgentServer } from "@morlay/dsh-agent/server";
import { provideAgentInstruction } from "@morlay/dsh-agent-instruction";
import { provideAgentLoop } from "@morlay/dsh-agent-loop";
import { ToolExecutorNative } from "@morlay/dsh-agent-loop/server";
import { provideAgentTeam, TeamServiceDefault } from "@morlay/dsh-agent-team/server";
import { provideAgentUse } from "@morlay/agent-use";
import { provideAttachment } from "@morlay/dsh-attachment";
import { provideAuth } from "@morlay/dsh-auth/server";
import { provideCommand } from "@morlay/dsh-command/server";
import { provideCompaction } from "@morlay/dsh-compaction";
import { provideConfigurableSandbox } from "@morlay/configurable-sandbox";
import { provideConversationServer } from "@morlay/dsh-conversation/server";
import { provideJobServer } from "@morlay/dsh-job/server";
import { ToolAskUser, providePermission } from "@morlay/dsh-permission/server";
import { provideNotifications } from "@morlay/notifications";
import { providePtc } from "@morlay/dsh-ptc";
import { FsSandbox, SandboxDefault, provideSandbox } from "@morlay/dsh-sandbox";
import { provideSessionMode } from "@morlay/session-mode";
import { provideShellServer } from "@morlay/dsh-shell/server";
import { provideSkill, SkillCatalogRow } from "@morlay/dsh-skill/server";
import { provideSubprocess } from "@morlay/dsh-subprocess/server";
import { provideTerminal } from "@morlay/dsh-terminal";
import { provideTimeline } from "@morlay/dsh-timeline";
import { provideUpload } from "@morlay/dsh-upload/server";
import { provideWebAccessServer } from "@morlay/dsh-web-access/server";
import { provideWorkspaceServer } from "@morlay/dsh-workspace/server";
import { StorageDomainDefault, provideStorage } from "@morlay/dsh-storage";
import { provideSetting } from "@morlay/dsh-setting/server";
import {
  SessionDataDefault,
  SessionProjectionCacheDefault,
  SessionProjectionStoreDefault,
  SessionQuerySqlite,
  SessionSearchSqlite,
  SessionStoreDefault,
} from "@morlay/dsh-session";
import { provideSessionServer } from "@morlay/dsh-session/server";
import {
  provideSessionPersistence,
  SessionPersistenceDefault,
} from "@morlay/dsh-session-persistence";
import { provideBetterSessionServer } from "@morlay/session-rdb/server";
import { UiSettingsPreferences, UiThemeSchema } from "@morlay/zephyr-app";

/**
 * 部署参数：**三项路径全由启动器给**（不读 `process.cwd()`、不向上找目录）。
 *
 * 三者是三个事实，别合并：`profileDir` 是装配根（依赖解析从它出发）、`defaultWorkingDirectory`
 * 是「用户从哪启动的」（agent、沙箱、终端都在这儿干活）、`dataDir` 是数据根。
 * 打包形态下它们互不相同：前两项一个在应用包内、一个在用户的项目目录。
 */
export interface CustomProvidersOptions {
  /** 装配根（`AppEnv.profileDir`）：dev 是工作区，打包形态是随包的 `Resources/runtime`。 */
  readonly profileDir: string;
  /** 数据根（`AppEnv.dataDir`，绝对路径）。 */
  readonly dataDir: string;
  /** 新会话 / agent 的起始目录（`AppEnv.defaultWorkingDirectory`）。 */
  readonly defaultWorkingDirectory: string;
}

/**
 * 本部署的模型目录（`llm-pi-ai` 的 ollama route）：没有它「模型」目录是空的、输入区的模型座位选不了东西。
 *
 * 配置分三层（行默认 → 这里的 patch → 用户层）：用户在设置里改过之后以**用户层**为准，
 * 落盘在 `<dataDir>/settings.toml`，只存相对前两层的差异。
 */
const OLLAMA_PROVIDER_CONFIG = {
  providers: {
    ollama: {
      apiKeyEnv: "OLLAMA_API_KEY",
      displayName: "Ollama Cloud",
      api: "openai-completions",
      baseURL: "https://ollama.com/v1",
      reasoning: "high",
      requestImageMaxBytes: 2_097_152,
      models: [
        {
          id: "deepseek-v4.1-flash:1214",
          name: "Dpsk V4.1 Flash 1214 @ Ollama Cloud",
          contextWindow: 1_000_000,
          input: ["text", "image"],
          reasoningEfforts: { off: null, low: "low", high: "high", max: "max" },
        },
      ],
    },
  },
};

/**
 * 入口清单：每组是一个域的整装入口，按「地基 → 域」的顺序拼起来。
 * @param options - 部署参数（三项路径，由启动器给）。
 * @returns 完整的 provider 清单。
 */
export function customProvidersOf(options: CustomProvidersOptions): ProviderEntry[] {
  return [
    // 凭据行必须最先：`connection` 行 mount 时就要 `Credentials` 的**面**（适配行的面在它自己的
    // mount 之后才绑上，排后面会拿到空壳——症状是 `credentials.modifyRecord is not a function`）。
    ...provideAuth(),
    ...appEnvProviders(options),
    ...frameworkProviders(),
    ...storageProviders(),
    ...sessionDataProviders(),
    ...agentProviders(),
    ...provideSessionMode(),
    ...settingProviders(),
    ...instructionProviders(),
    ...environmentProviders(),
    ...taskProviders(),
    ...workspaceProviders(),
    ...conversationHostProviders(),
    ...runtimeProviders(),
  ];
}

/**
 * 部署参数（`AppEnv`）：**排第一条**，是所有「行自己取值」的来源——`SessionPersistenceRdb` 从它派生会话库
 * 路径、`SandboxPolicyDefault` 取兜底根、`WorkingDirectoryDefault` 取默认目录。
 * @param options - 启动器给的三项路径。
 * @returns provider 条目。
 */
function appEnvProviders(options: CustomProvidersOptions): ProviderEntry[] {
  return [
    ...provideAppEnv(
      configure(AppEnvDefault, {
        profileDir: options.profileDir,
        dataDir: options.dataDir,
        defaultWorkingDirectory: options.defaultWorkingDirectory,
      }),
    ),
  ];
}

/**
 * framework 链（`@morlay/zephyr-app` 的 `provideFrameworkHost()`）：web / connection / typert / 路由表…
 *
 * 一条入口装全，顺序是框架层的事实；装配面不再手拼，也不再靠注释维持顺序。
 * @returns provider 条目。
 */
function frameworkProviders(): ProviderEntry[] {
  return [...provideFrameworkHost()];
}

/**
 * 存储 hub：KV 域路由到 **rdb**（会话落盘与 KV 域同一个库，事务能跨着用，`<dataDir>/storages/` 不再创建）。
 *
 * 不装 json 后端：它是要求 `root` 的可选集成行，装上会多一个没人路由的目录。
 * @returns provider 条目。
 */
function storageProviders(): ProviderEntry[] {
  return [...provideStorage(configure(StorageDomainDefault, { backend: "rdb" }))];
}

/**
 * 会话数据面：落盘 / 数据面 / 投影 / 检查点 / 查询 / 计量。下游（agent 域、配置域的 LLM 行）都吃这里的面。
 *
 * 本部署的两条取舍：
 * - 落盘换 RDB（`@morlay/session-rdb`）：官方 jsonl 行用 `without` 剔掉，同名 `SessionPersistence` 由 RDB 实现接管；
 * - 查询与检查点也走 RDB（同库同事务，撤回才能按水位截断）：剔掉 sqlite 查询与 KV 版检查点；
 * - 检索同理（`sessionSearch` 由 `@morlay/session-rdb` 的 `SessionSearchRdb` 读同一个库）；
 *   store / 投影 store 的正主是后面 `conversationHostProviders()` 那段，这里一并剔掉避免撞名。
 * @returns provider 条目。
 */
function sessionDataProviders(): ProviderEntry[] {
  return [
    ...provideSessionPersistence(without(SessionPersistenceDefault)),
    ...provideBetterSessionServer(),
    ...provideSessionServer(
      without(SessionQuerySqlite),
      without(SessionSearchSqlite),
      without(SessionProjectionCacheDefault),
      without(SessionStoreDefault),
      without(SessionProjectionStoreDefault),
    ),
  ];
}

/**
 * agent 域：骨架 + 三条线上行（`provideAgentServer()`）、命令注册表、循环期行、Agent Teams。
 *
 * 执行器只有一个：本部署选 PTC（`providePtc()` 把它装成根作用域的部署默认），上游 native 行与之互斥
 * （`setExecutor` 抛 "Only one tool executor may be registered in each scope"），所以在这里剔掉。
 *
 * 模型来源（`provideLlmProviders`）不在这段：那是「用哪家模型」的配置，与域骨架是两个主题，在设置段装。
 * @returns provider 条目。
 */
function agentProviders(): ProviderEntry[] {
  return [
    ...provideAgentServer(),
    ...provideCommand(),
    ...provideAgentLoop(without(ToolExecutorNative)),
    // Agent Teams：团队服务（`agentTeams`）+ 那套工具（`team_task_*` / `send_message` / `list_agents` …）。
    // 派生队友用上游 `subagent` / `subagent_fork`；上游那两行**不禁**——两套并存是本部署的选择。
    // 上游开关 `defaultEnabled` 打开：新会话自动写 `team/mode { enabled: true }`（团队模式默认开）。
    ...provideAgentTeam(configure(TeamServiceDefault, { defaultEnabled: true })),
  ];
}

/**
 * 配置域：设置机制 + 模型来源 + 两个具体设置项的 schema（机制在框架层）。
 *
 * 设置机制先装：provider 行的 `onInit` 要往 `SettingSchema` 里注册自己的 schema。
 * @returns provider 条目。
 */
function settingProviders(): ProviderEntry[] {
  return [
    ...provideSetting(),
    ...provideLlmProviders(configure(LlmPiAi, OLLAMA_PROVIDER_CONFIG)),
    // 主题的 durable schema 与「开发者工具」偏好：两个具体设置项由框架层注册。
    UiThemeSchema,
    UiSettingsPreferences,
  ];
}

/**
 * 指令 / 压缩 / 技能。
 *
 * `without(SkillCatalogRow)`：本部署装了上游 `SessionController`，它在 init 里 `new SessionSkillCatalog(ctx)`
 * 占住了 `sessionSkillCatalog`，适配行再装一遍就是同名重复注册（端点行按令牌优先、按名回退，两种拓扑都成立）。
 * @returns provider 条目。
 */
function instructionProviders(): ProviderEntry[] {
  return [
    ...provideAgentInstruction(),
    ...provideCompaction(),
    ...provideSkill(without(SkillCatalogRow)),
  ];
}

/**
 * 环境与上传：ptc 运行时、附件、浏览器 / 桌面操作（两条 MCP 客户端行）、文件上传。
 *
 * `provideAgentUse()` 的两条行只要 `tools` 服务：命令找不到时照常激活、只是不产出工具
 * （上游默认 `failOnStartupError: false`）。上传行要 agent 目录、附件、命令注册表、连接四份面。
 * @returns provider 条目。
 */
function environmentProviders(): ProviderEntry[] {
  return [...providePtc(), ...provideAttachment(), ...provideAgentUse(), ...provideUpload()];
}

/**
 * 任务面：job（含开发态换树要用的「job 忙不忙」判据）与 timeline 的宿主半。
 *
 * timeline 是副作用行（不发布服务），要 `agents` / `sessions` / `sessionProjections` / `tools` / `llm` /
 * `systemPrompt` 六个面；浏览器半在 client 清单里，缺一半就是「有工具没页签」或反之。
 * @returns provider 条目。
 */
function taskProviders(): ProviderEntry[] {
  return [...provideJobServer(), ...provideTimeline()];
}

/**
 * 工作区：注册表 + 目录选择 + `workspaceFiles` / `desktopFiles` 两个面（一个入口）。
 *
 * 文件面要沙箱策略与会话/持久化，所以这一段排在运行时与持久化之后。
 * @returns provider 条目。
 */
function workspaceProviders(): ProviderEntry[] {
  return [...provideWorkspaceServer()];
}

/**
 * 对话域宿主半：数据面 / 引用解析 / 会话端点 / 标题 / 交付物（一包一个整装入口）。
 *
 * 两个 `without` 是本部署的取舍：查询走 RDB（见 `sessionDataProviders()`），`SessionDataDefault` 上面已装过
 * 一条（同名再注册会抛 `service "sessionData" has been registered`）。
 * @returns provider 条目。
 */
function conversationHostProviders(): ProviderEntry[] {
  return [...provideConversationServer(without(SessionQuerySqlite), without(SessionDataDefault))];
}

/**
 * 运行时地基与会话外的几个域：子进程、沙箱、shell（含右栏终端）、权限、web 访问。
 *
 * 沙箱换成本部署的可配置实现：`provideConfigurableSandbox()` 的两个实现（`Sandbox` / `FileSystem`）要顶掉
 * 官方那两行，否则 `<dataDir>/sandbox.toml` 里的 access 规则不会被读（症状是 agent-browser 起不来）。
 * 兜底根与档位都不在这里给：`SandboxPolicyDefault` 自己取 `AppEnv.defaultWorkingDirectory` 与默认 `workspace-write`。
 * @returns provider 条目。
 */
function runtimeProviders(): ProviderEntry[] {
  return [
    ...provideSubprocess(),
    ...provideSandbox(without(SandboxDefault), without(FsSandbox)),
    ...provideConfigurableSandbox(),
    // 终端三条宿主行（注册表 / 侧栏终端后端 + 用户终端工具 / 六个 PTY 工具）：注册表发布 `terminals` 服务，
    // 面板行要 `provideShellServer()` 的 `terminalController` 面，所以排它后面；浏览器半（右栏终端标签）
    // 归 `@morlay/dsh-shell/ui` 的 `SidebarTerminalSlots`，在 client 清单里。
    ...provideShellServer(),
    ...provideTerminal(),
    // 原装 `ask_user_question`（上游 `ToolAskUser`）是阻塞工具、等待受 `run_code` 的 120 秒执行超时限制；
    // 换成异步的统一消息中心（`@morlay/notifications` 的同名工具：立即 pending，答案经通知中心回投）。
    ...providePermission(without(ToolAskUser)),
    ...provideNotifications(),
    ...provideWebAccessServer(),
  ];
}
