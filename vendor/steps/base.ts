// 同步基线：摘掉上游的非产品面与不参与本仓装配的包，并删掉上游清单的 devDependencies。
// 这一批最先跑——后面的补丁与导出改写都建立在「工作树只剩本仓要用的上游面」之上。

import type { Step } from "../../.agents/skills/zephyr-upstream-sync/scripts/upstream-sync/src/steps.ts";

export const steps: Step[] = [
  // 上游的非产品面（文档站 / 仓库脚本 / 测试快照 / 基准 / python）：用 glob，不存在就删 0 项。
  { type: "rm", glob: "website" },
  { type: "rm", glob: "scripts" },
  { type: "rm", glob: "snapshots" },
  { type: "rm", glob: "benchmarks" },
  { type: "rm", glob: "python" },
  // 上游的交付面整棵摘掉（apps/*、bundle 包体、sdk、harness-dev-context、subagent-{dsh-sdk,codex}）：本仓装配面是
  // apps/zephyr-custom，这些包一个都不被引用；它们互相钉住，必须整条一起删（只删一段会让 pnpm install 报
  // 「依赖了不在 workspace 的包」）。bundle 的装配清单 yml 留下——devkit audit 拿它当上游装配基准。
  { type: "rm", glob: "apps" },
  // 只删 bundle 的包体（清单 / 源码 / 测试 / locale / presets / tsconfig / README），清单 yml 留下（见上）。
  { type: "rm", glob: "packages/bundle/*/package.json" },
  { type: "rm", glob: "packages/bundle/*/src" },
  { type: "rm", glob: "packages/bundle/*/tests" },
  { type: "rm", glob: "packages/bundle/*/locale" },
  { type: "rm", glob: "packages/bundle/*/presets" },
  { type: "rm", glob: "packages/bundle/*/tsconfig.json" },
  { type: "rm", glob: "packages/bundle/*/README*.md" },
  { type: "rm", glob: "packages/bundle/*/README*.yaml" },
  { type: "rm", glob: "packages/bundle/README*.md" },
  { type: "rm", glob: "packages/bundle/README*.yaml" },
  { type: "rm", glob: "packages/sdk" },
  { type: "rm", glob: "packages/context/harness-dev-context" },
  { type: "rm", glob: "packages/subagent/subagent-dsh-sdk" },
  { type: "rm", glob: "packages/subagent/subagent-codex" },
  // 扫码登录包绑在 web-app bundle 上（它要 `webApp` 服务，本仓的 bundle 只留装配清单、没有包体）→ 永远激活不了，整包删掉。
  { type: "rm", glob: "packages/client/remote-connection" },
  // 上游清单的 devDependencies 整段删（结构化删字段，不做正则）：本仓不跑上游 lint/test，那些 devDeps 只会
  // 参与 install；源码 import 到的浏览器依赖由这条 json 步骤先认领进 dependencies 再删。
  { type: "json", glob: "**/package.json", drop: ["devDependencies"] },
];
