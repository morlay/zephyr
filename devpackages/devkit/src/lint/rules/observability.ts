// 可观测性的编码约定：**业务代码不许 `console.log` / `console.debug` / `console.info`**。
//
// 日志走 `ctx.log` / `Logger`（结构化、带 traceId、可被收集端过滤）；随手 `console` 输出的那一行
// 永远进不了日志流，等于「排查时不存在」。
//
// `console.warn` / `console.error` 保留：它们是**没有日志面的出口**——启动失败（进程还没装好日志行）、
// 浏览器半（没有 OTel provider）、`ZEPHYR_DEBUG_*` 诊断开关。除此之外的失败应当走 `logger.error`。
import type { OxlintConfig } from "oxlint";

const observability: OxlintConfig = {
  rules: {
    "no-console": ["error", { allow: ["warn", "error"] }],
  },
  overrides: [
    {
      // 测试与 fixture 用 console 输出诊断（vitest 自己收走），不按业务代码判。
      files: [
        "**/__tests__/**",
        "**/*.spec.ts",
        "**/*.spec.tsx",
        "**/*.spec.dom.ts",
        "**/*.spec.dom.tsx",
      ],
      rules: { "no-console": "off" },
    },
    {
      // 工具链与技能脚本（CLI / 审计 / 生成器 / 同步器）的进度输出就是它们的正常出口，不是业务日志。
      files: ["devpackages/**", ".agents/skills/**"],
      rules: { "no-console": "off" },
    },
  ],
};

export default observability;
