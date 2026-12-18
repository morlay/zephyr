// 第三方模块的 RSC 指令 `"use client"`（上游 React 组件库 `@ui-sdk/react` 的 dist 每个文件首行都带）。
//
// 本工具的浏览器面产物（client 工厂 / ESM 库 / 依赖预打包）没有 RSC 语义，合并进产物后指令本来就会丢；
// rolldown 对非入口模块的模块级指令会报 `[MODULE_LEVEL_DIRECTIVE]`（「打包时可能不被保留」），
// 一条组件库就把构建日志刷成上百条。
//
// 在 transform 阶段把这一行剥掉（保留前置空白与注释）：告警消失，产物与之前一致。
// **只剥 `"use client"`**：`"use server"` 出现在浏览器产物里说明构建错了，仍要告警。
// 口径与 `zephyr-dev` 联邦构建的同名插件一致（两边不能共享模块：工具链不被产品包 import）。
import type { Plugin } from "rolldown";

/** 文件开头的模块级指令 `"use client"`（前置空白与注释照原样留下）。 */
const USE_CLIENT_DIRECTIVE =
  /^((?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*)(["'])use client\2;?[ \t]*(?:\r?\n|$)/u;

/**
 * 剥掉第三方模块的 `"use client"` 指令。
 * @returns 一个 rolldown 插件（pre），只改文件开头的那一行。
 */
export function useClientDirectivePlugin(): Plugin {
  return {
    name: "devkit-strip-use-client",
    transform(code: string) {
      if (!code.includes("use client")) return null;
      const stripped = code.replace(USE_CLIENT_DIRECTIVE, "$1");
      return stripped === code ? null : { code: stripped, map: null };
    },
  };
}
