// 三份可覆盖的缺省清单：留什么、丢什么、换成什么文案。
import { PERSONA_PREFIX_SECTION, PERSONA_SUFFIX_SECTION } from "@morlay/dsh-agent/contract";
import { RULES_SECTION } from "./reminder.ts";

// 留在系统提示词里的 section：部署级 persona（子 agent 在 agent 作用域注册的同名 persona 也命中）、规则声明，
// 以及工具声明的两条载体。后者留着的理由：PTC 生效时 `tools:sdk` 是被换成**稳定骨架**的（字节不随工具集变），
// 降级成 reminder 反而每步都追加一条、破坏前缀缓存——前缀缓存正是 PTC 骨架存在的意义。
export const DEFAULT_KEEP: readonly string[] = [
  PERSONA_PREFIX_SECTION,
  PERSONA_SUFFIX_SECTION,
  RULES_SECTION,
  "tools:sdk",
  "tools:ptc-only",
];

// 不进提示词的 section：harness 自带的开场白与平台运维说明、本部署不装配的工具说明、平台外壳说明；
// `tool:pty-panel` 的要点已吸收进 shell 组正文（终端在用户侧栏可见、control 交接、close 语义等），原文不再进提示词。
export const DEFAULT_SUPPRESS: readonly string[] = [
  "harness:identity",
  "harness:source",
  "app:web-surface",
  "tool:lsp",
  "tool:pty",
  "tool:pty-panel",
  "tool:session-query",
  "tool:cordis",
  "tool:ralph",
];

// 改写成中文的上游说明（内容忠实原意）。
export const DEFAULT_REPLACE: Readonly<Record<string, string>> = {
  "context:file-reference":
    "以 @ 开头的词是用户显式引用的工作区路径，相对于工作区根。结尾带斜杠表示目录：需要时列目录内容。" +
    "其余是文件：需要内容时用 read 工具读取，不要在读取前声称自己已经看过。" +
    '用 @"..." 括住含空格的路径。',
  "ui:deliverable-file-references":
    "成功创建或修改文件后，在最终回复里点明主要产物。除命令、配置表达式与代码块之外，" +
    "每处提到已存在的文件都要链到它的完整路径（相对工作目录或绝对路径）；已知行号时在目标后加 " +
    "`#L24` 或 `#L24-L30`。链接文本用文件名或清晰别名，只加够区分的父目录，不要把完整路径放进标签；" +
    "默认只用文件名，需要精确位置时在标签后接 `:24` 或 `:24–30`（不带 `#` 或 `L`）。",
  // 时间线的规划说明。上游按主 agent / 受派子 agent 各给一版，而通道只能按 section 名整体改写；
  // 合成一段让两类角色各取自己那份职责（子 agent 另有派活上下文，按它认领任务引用）。
  "timeline:planning":
    "## 用任务树做多步规划\n\n" +
    "动手前先复用这个目标已有的树，没有就用 timeline_tree 新建：按交付物分组，把大步骤拆成可勾选的子任务。" +
    "在有意义的检查点用 timeline_tasks 更新叶子、按范围变化改树；已完成的工作保留。\n\n" +
    "计划中的工作要收尾时，先保存进度，再用 timeline_pull 查这个目标还剩什么：在范围内继续可做的工作并重复检查；" +
    "被阻塞的依赖重查一次，记下剩下的阻塞；暂停的工作只在用户要求时恢复。\n\n" +
    "共享树由主 agent 负责：派活前先把任务落库，派活与改派的消息里写明 `Timeline: tree=<id>; tasks=<ids>`、" +
    "范围与完成判据；转述相关讨论与暂停 / 继续请求；保存 worker 的进度与阻塞，核对结果后才标 done；" +
    "共享答复由主 agent 保存；等 worker 时先保存进度并让出。受派的子 agent 不拥有共享树：按派活消息里的 " +
    "tree / task 引用，在自己的里程碑、阻塞与完成时向父 agent 报告已核对的结果与剩余工作，缺 id 就在第一个检查点问；" +
    "讨论结论交父 agent 保存。\n\n" +
    "开启间隔报告时它独立运行；回复聚焦用户的工作。",
};
