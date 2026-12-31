// `.css.ts`（vanilla-extract）的编译与内联注入：与 `zephyr-dev/src/cordis-assets/vanilla-css.ts` **逐字同形**
// （除本文件的 import 路径）：单包构建（`devkit build`）与 dev / 联邦链的 class 名与注入方式必须一致。
//
// 与 `cssInlinePlugins` 同形：产物是「执行时注入 `<style>` + 具名导出 class 名」的 ESM 模块，style tag 用
// `data-plugin-css` 去重（{@link styleInjectionBlock} 那一份）。差别只在 class 名由 vanilla-extract 生成
// （`<文件>_<局部名>__<hash>`，`identOption: "debug"`：两条链显式传同一个，dev 与构建产物才一致），
// 且变量名走主题契约（`var(--zui-*)`：主题由 `theme.css.ts` 的 `createGlobalTheme` 产出 our vars 的浅 / 深值 ——
// our design system 手写在 `zephyr-ui/src/theme/`；上游 `--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*` 的映射 / 复写是
// 后续阶段（未做）；本插件只编译，不产出值）。
//
// 为什么不用 `@vanilla-extract/vite-plugin` / `rollup-plugin`：那两个插件把样式产出成独立的 CSS 文件 / 资源
// 再走各自的 CSS 管线——这条链的产物是**自包含单文件**（样式内联进 JS），且 vite 8（rolldown）与
// rollup-plugin 的 CSS 产物语义未知。直接调 `@vanilla-extract/integration` 的 `compile` +
// `processVanillaFile`，把 CSS 经 `serializeVirtualCssPath` 换成本包的注入语句，两条链一个实现。
import { stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { compile, processVanillaFile, type IdentifierOption } from "@vanilla-extract/integration";
import { transform } from "lightningcss";
import type { Plugin } from "rolldown";
import { resolveFileSpecifier, styleInjectionBlock } from "./css.ts";

/** 虚拟 id 前缀：`.css` 源文件按它换成虚拟模块（后缀不能是 `.css`，否则会被 CSS 管线接管）。 */
const VANILLA_PREFIX = "\0dsh-vanilla-css:";
const VIRTUAL_SUFFIX = ".mjs";

/** `.css.ts` / `.css.tsx`（vanilla-extract 的样式源）。 */
const VANILLA_FILE = /\.css\.(?:ts|tsx)$/u;

/**
 * 类名与变量名的标识选项：**两条链显式传同一个值**。
 *
 * 缺省值是按 `NODE_ENV` 选的（production → `short`），dev 与构建各取一边就会漂：同一个组件在两条链
 * 上类名不同。`debug` 形如 `Separator_separator__jrl0uo0`（含文件名与局部名，排查时看得见是哪个）。
 */
const IDENT_OPTION: IdentifierOption = "debug";

/** 包根缓存（`compile` 的 `cwd`：fileScope 的相对路径与包名都按它算）。 */
const packageRootCache = new Map<string, string>();

/**
 * 一个 `.css.ts` 所属包的根目录（向上找最近的 `package.json`）。
 * @param file - `.css.ts` 的绝对路径。
 * @returns 包根（绝对路径）。
 */
async function packageRootOf(file: string): Promise<string> {
  const cached = packageRootCache.get(file);
  if (cached !== undefined) return cached;
  let dir = dirname(file);
  for (;;) {
    const known = packageRootCache.get(dir);
    if (known !== undefined) {
      packageRootCache.set(file, known);
      return known;
    }
    try {
      await stat(join(dir, "package.json"));
      packageRootCache.set(dir, dir);
      packageRootCache.set(file, dir);
      return dir;
    } catch {
      // 继续向上：包根在更外层。
    }
    const parent = dirname(dir);
    if (parent === dir) throw new Error("找不到 .css.ts 所属的 package.json：" + file);
    dir = parent;
  }
}

/** `serializeVirtualCssPath` 的参数（只用到这三项）。 */
export interface VanillaCssPluginOptions {
  /** 注入 style 的归属（插件 id）：写进 `data-plugin`。 */
  name: string;
  /** 压缩样式文本（与 `cssInlinePlugins` 的 `minify` 同义：缺省开）。 */
  minify?: boolean;
  /** 每个虚拟模块编译时依赖的源文件（含被 bundle 的 theme 等）：dev 侧据此做 HMR 失效。 */
  onWatch?: (virtualId: string, files: readonly string[]) => void;
}

/**
 * `.css.ts` 插件（rolldown 与 vite 都能挂：钩子只用两边共有的 `resolveId` / `load`）。
 * @param options - 注入归属、压缩开关与依赖回调。
 * @returns 插件数组（一张表一个插件）。
 */
export function vanillaCssPlugins(options: VanillaCssPluginOptions): Plugin[] {
  return [
    {
      name: "dsh-vanilla-css",
      resolveId: {
        // 与 `cssInlinePlugins` 同理：`order: "pre"` 才拿得到原始 specifier（不被查询串改写）。
        order: "pre",
        async handler(source: string, importer: string | undefined) {
          // 虚拟模块里的**裸导入**（recipe 生成的 `@vanilla-extract/recipes/createRuntimeFn` 等）：虚拟 id 带 `\0`
          // 前缀，默认解析器把这个 importer 当文件路径会算出不存在的目录（node_modules 找不到）。换回真实文件路径再解析
          // （`skipSelf` 免得再进本插件）。
          if (importer !== undefined && importer.startsWith(VANILLA_PREFIX)) {
            const realImporter = importer.slice(VANILLA_PREFIX.length, -VIRTUAL_SUFFIX.length);
            return await this.resolve(source, realImporter, { skipSelf: true });
          }
          const clean = source.replace(/\?.*$/u, "");
          if (!VANILLA_FILE.test(clean)) return null;
          return VANILLA_PREFIX + resolveFileSpecifier(clean, importer) + VIRTUAL_SUFFIX;
        },
      },
      async load(virtualId: string) {
        if (!virtualId.startsWith(VANILLA_PREFIX)) return null;
        const file = virtualId.slice(VANILLA_PREFIX.length, -VIRTUAL_SUFFIX.length);
        // 虚拟 id 让真实源文件落在 watch 图之外，这里补回来。
        this.addWatchFile(file);
        const cwd = await packageRootOf(file);
        const { source, watchFiles } = await compile({
          filePath: file,
          identOption: IDENT_OPTION,
          cwd,
        });
        for (const dependent of watchFiles) this.addWatchFile(dependent);
        options.onWatch?.(virtualId, watchFiles);
        return await processVanillaFile({
          source,
          filePath: file,
          identOption: IDENT_OPTION,
          outputCss: true,
          // CSS 不进产物文件也不另起 CSS 模块：换成与 CSS Modules 同形的注入语句（块作用域包起来，
          // 同一模块有多个 fileScope 时各自的 `const css` 不冲突）。
          serializeVirtualCssPath: ({ fileScope, source: css }) => {
            const compressed = transform({
              filename: fileScope.filePath,
              code: Buffer.from(css),
              minify: options.minify ?? true,
            }).code.toString();
            return [
              "{",
              styleInjectionBlock({
                // tag 身份 = 包名 / 源内相对路径：跨机器可复现，且与 CSS Modules 那个「最后一个 /packages/
                // 之后」的形态同样唯一（同一个源被两个产物内联时只注入一次）。
                tagId: `${fileScope.packageName}/${fileScope.filePath}`,
                css: compressed,
                name: options.name,
              }),
              "}",
            ].join("\n");
          },
        });
      },
    },
  ];
}
