// `import.meta.glob` 的类型（vite 在构建期展开它：dev 与 vitest 原生支持，构建链由 zephyr-dev 的插件处理）。
// app 没引 `vite/client` 类型，这里钉一条最小声明让类型检查认它（`.d.ts` 里无 import/export，接口直接合并全局）。
interface ImportMeta {
  glob(
    pattern: string | readonly string[],
    options?: { readonly eager?: boolean },
  ): Record<string, unknown>;
}
