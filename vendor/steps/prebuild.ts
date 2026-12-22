// 前置是 sync + patch 的干净基线（上游 tsconfig 已在 patch 末尾删掉；typert 用自建的 AST 生成器）。

import type { Step } from "../../.agents/skills/zephyr-upstream-sync/scripts/upstream-sync/src/steps.ts";

export const steps: Step[] = [
  // 上游包清单（哪些包有 `./remote` 面 = 有 typert 产物）：与 typert 产物同批同生共死，lint 只读这份小文件。
  {
    type: "package-exports",
    file: "package-exports.json",
    // **装配面 = 这份列表叠起来的结果。** 这是「加载哪些 bundle」的唯一入口：
    // 加一个功能包或试验包就是往这里加一行（读它的 `dsh.bundle.patch`）。
    //
    // 前两个是**核心 bundle**：它们的 `package.json` 在 `patch` 阶段被删了（依赖链 `apps/*` /
    // `packages/sdk/*` 已整条摘除，留着会让 `pnpm install` 报「依赖了不在 workspace 的包」），
    // 所以按短名映射到 `packages/bundle/<短名>/cordis.patch.yml`。
    //
    // `dsh-timeline` 是**功能 bundle**：它在上游 `experimental/timeline/` 下，有自己的
    // `dsh.bundle.patch`——试验性包就是这样加进来的。
    bundles: [
      "@deepseek-ai/dsh-base",
      "@deepseek-ai/dsh-web-app",
      "@deepseek-ai/dsh-timeline",
    ],
    // **我们明确不做的产品面**：这些功能本部署没有，装它们只会拉起没人读的行。
    // 每条都写清是哪个产品面——判据要能回答「我们到底缺不缺」，不是「谁没 import」。
    exclude: {
      "@deepseek-ai/dsh-cli-account": "本部署不做 DeepSeek 账号体系",
      "@deepseek-ai/dsh-host-authentication-token": "本部署不做 DeepSeek 账号体系",
      "@deepseek-ai/dsh-llm-deepseek-account": "本部署不做 DeepSeek 账号体系",
      "@deepseek-ai/dsh-mcp-account": "本部署不做 DeepSeek 账号体系",
      "@deepseek-ai/dsh-web-deepseek-api": "本部署不做 DeepSeek 账号体系",
      "@deepseek-ai/dsh-client-ui-account-notifications": "本部署不做 DeepSeek 账号体系",
      "@deepseek-ai/dsh-client-ui-settings-account": "本部署不做 DeepSeek 账号体系",
      "@deepseek-ai/dsh-creation-recommendations": "不做插件市场与推荐",
      "@deepseek-ai/dsh-command-goal": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-goal-round-driver": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-tool-goal": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-workflow-ptc": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-client-ui-goal": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-client-ui-plan": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-client-ui-schedule": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-session-log-deepseek": "不做消息反馈与 telemetry 上报",
      "@deepseek-ai/dsh-session-log-export": "不做消息反馈与 telemetry 上报",
      "@deepseek-ai/dsh-session-telemetry-otel": "不做消息反馈与 telemetry 上报",
      "@deepseek-ai/dsh-client-ui-message-feedback": "不做消息反馈与 telemetry 上报",
      "@deepseek-ai/dsh-client-script-realm-iframe": "不做运行时换代码（脚本沙箱 / 自修改）",
      // ── 装配面里有、但本部署不做 ──
      "@deepseek-ai/dsh-deepseek-account": "本部署不做 DeepSeek 账号体系",
      "@deepseek-ai/dsh-client-ui-connector-account": "本部署不做 DeepSeek 账号体系",
      "@deepseek-ai/dsh-client-ui-plugin-manager": "不做插件市场与推荐",
      "@deepseek-ai/dsh-host-plugin-inventory": "不做插件市场与推荐",
      "@deepseek-ai/dsh-plugin-recommendations": "不做插件市场与推荐",
      "@deepseek-ai/dsh-client-ui-plugin-recommendations": "不做插件市场与推荐",
      "@deepseek-ai/dsh-goal": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-schedule": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-tool-workflow": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-plan-mode": "不装 Goal / Schedule / Plan / Workflow 四条编排链",
      "@deepseek-ai/dsh-command-feedback": "不做消息反馈与 telemetry 上报",
      "@deepseek-ai/dsh-message-feedback": "不做消息反馈与 telemetry 上报",
      "@deepseek-ai/dsh-office-kit": "不生成 docx / pptx 一类办公文档",
      "@deepseek-ai/dsh-cordis-host-runner": "不做运行时换代码（脚本沙箱 / 自修改）",
      "@deepseek-ai/dsh-mcp-manager": "不做运行时换代码（脚本沙箱 / 自修改）",
      "@deepseek-ai/dsh-client-script-realm": "不做运行时换代码（脚本沙箱 / 自修改）",
      "@deepseek-ai/dsh-client-ui-dockkit": "纯 UI 布局库（零 cordis）：本仓用自己的槽位与布局面",
      // ── 我们不做、且上游界面也没有的（原 settings 页）──
      "@deepseek-ai/dsh-client-ui-settings-agent-loop": "agent-loop 并行上限设置页：本仓设置项走 dsh-setting 的 schema 注册表，页面未实现",
      "@deepseek-ai/dsh-client-ui-settings-session-log": "Session-log 上传设置页：同上，页面未实现",
      "@deepseek-ai/dsh-client-ui-settings-shell": "shell 超时与每流输出上限设置页：同上，页面未实现",
      "@deepseek-ai/dsh-client-ui-settings-subagent": "subagent 递归深度与并行容量设置页：同上，页面未实现",
      "@deepseek-ai/dsh-client-ui-settings-web-search": "web search / fetch provider 菜单设置页：同上，页面未实现",
      "@deepseek-ai/dsh-client-ui-agent-preset": "preset 的三个界面（默认值 / 本节 seat / 组合编辑器）：本仓未实现",
      "@deepseek-ai/dsh-deliverable-file-references": "文件链接与交付物的 model guidance：本仓的对应引导在 dsh-conversation 的提示词装配里",
      "@deepseek-ai/dsh-host-directory-picker-auto": "启动时自适应选 native/browse 后端的衔接包：本仓用 dsh-workspace 的 directoryPicker 组直接承载上游面",
      "@deepseek-ai/dsh-upstream-skills": "CLI 应用插件的技能注册宿主：本部署不做 CLI 插件生态",
      "@deepseek-ai/dsh-client-ui-creation-recommendations": "不做插件市场与推荐",
      "@deepseek-ai/dsh-plugin-package-inventory-deepseek": "不做插件市场与推荐",
      "@deepseek-ai/dsh-skill-office": "不生成 docx / pptx 一类办公文档",
      "@deepseek-ai/dsh-cordis-client-runner": "不做运行时换代码（脚本沙箱 / 自修改）",
      "@deepseek-ai/dsh-typert-loader": "不做运行时换代码（脚本沙箱 / 自修改）",
      // ── 被本仓能力替代、且不装配的（试验性上游功能）──
      "@deepseek-ai/dsh-tool-todo": "todo_write 工具：本仓用 dsh-timeline 承载任务清单，不装上游这一条",
      "@deepseek-ai/dsh-action-cards": "答案下方的操作卡片：用途未明（试验性），本部署不装配",
      "@deepseek-ai/dsh-client-ui-action-cards": "同上，客户端半：本部署不装配",
    },
    // **我们用自己的实现替换了**的上游包：功能都做了，只是不装上游那一条。
    // 与 `exclude` 分开是**语义**要求：混在一起，「不做」与「替换」就分不出来了。
    superseded: {
      "@deepseek-ai/dsh-client-ui-shortcuts": "本仓 @morlay/zephyr-app/client 的 Shortcuts 契约",
      "@deepseek-ai/dsh-shared-texture": "本仓 zephyr-app/client 的槽位渲染面",
      "@deepseek-ai/dsh-client-ui-brand-official": "本仓 zephyr-ui 的品牌配置",
      "@deepseek-ai/dsh-client-ui-cordis": "本仓 zephyr-app/client 的加载器面",
      "@deepseek-ai/dsh-client-ui-entry-customization": "本仓 zephyr-app/client 的入口装配",
      "@deepseek-ai/dsh-host-webserver": "本仓 zephyr-app 的 WebServer 契约与 MuxServer 接管 HTTP/upgrade 路由注册",
      "@deepseek-ai/dsh-client-modules": "本仓 zephyr-dev 的 client-modules / federation 接管 __DSH_BOOT__ 入口图与 bundle 投递",
      "@deepseek-ai/dsh-otel": "本仓 zephyr-app 的 otel-logger.service.ts 接管 OTLP 日志通道",
      "@deepseek-ai/dsh-client-hmr": "本仓 zephyr-dev 的 dev-hmr / federation 接管客户端图与重建 bundle 投递",
    },
  },
  // typert 三件套（源码面 + 类型面）与只编不得不编译的 native addon（`.node` 是二进制产物）。
  { type: "typert" },
  { type: "native" },
];
