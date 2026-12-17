// 两份可覆盖的缺省清单：留什么、丢什么。
import { PERSONA_PREFIX_SECTION, PERSONA_SUFFIX_SECTION } from "@morlay/dsh-agent/contract";
import { RULES_SECTION } from "./reminder.ts";

// 留在系统提示词里的 section：部署级 persona（子 agent 在 agent 作用域注册的同名 persona 也命中）、规则声明，
// 以及工具声明的两条载体。后者留着的理由：PTC 生效时 `tools:sdk` 是被换成**常量骨架**的（字节不随工具集变），
// 降级成 reminder 反而每步都追加一条、破坏前缀缓存——前缀缓存正是 PTC 骨架存在的意义。
export const DEFAULT_KEEP: readonly string[] = [
  PERSONA_PREFIX_SECTION,
  PERSONA_SUFFIX_SECTION,
  RULES_SECTION,
  "tools:sdk",
  "tools:ptc-only",
];

// 不进提示词的 section：harness 自带的开场白与平台运维说明、本部署不装配的工具说明、平台外壳说明。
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
