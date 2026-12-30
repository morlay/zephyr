# 如何验证（devkit）

devkit 是构建期与审计工具的合体：没有运行期产物，判据都不需要起服务。通用证据矩阵见[仓库根的如何验证](../../../../.agents/standards/HOW_TO_VERIFY.md)，
这里只写本包的接缝与命令；逐条判据扫什么见[审计判据](./AUDIT_RULES.md)，类型门与检查器的覆盖差见[类型门](./TYPE_GATE.md)。

## 判据

1. 构建侧、审计侧、发布侧与文档生成的 spec 全绿：`pnpm exec vitest run devpackages/devkit`。
2. 逐包判据 + 根上汇总（与 `just audit` 同一条命令）：`pnpm exec devkit audit`。
3. 单包构建与清单写回（与 `just build` 同一条命令）：`pnpm exec devkit build --filter <包>`。
4. 规则与类型（`src/lint/rules/base.ts` 的 `typeAware` + `typeCheck`）：`pnpm exec oxlint devpackages/devkit`。
5. 格式：`pnpm exec oxfmt --check devpackages/devkit`。
6. 改过 `package.json` 时 lock 认识新依赖：`pnpm install --lockfile-only` 后看 `pnpm-lock.yaml` 的 importer。
7. 定义权地图（生成 / 校验）：`pnpm exec devkit docs` 写盘、`pnpm exec devkit docs --check` 只校验（与源不一致或缺失退出 1）；`just docs` 是本仓 trigger。

从仓库根跑（测试里有 `process.chdir` 的用例，cwd 由 vitest 的 fork 隔离）。

## 范围（`just audit` 到底扫了什么）

```
just audit [--write] [--assembly]
  → devkit audit（进程内，`audit/kernel.ts`）
    → auditPackage × 每包                          # 逐包判据（只出事实与违规原文；包清单由 pnpm 递归给出）
    → summarizeAudit [--write] [--assembly]        # 根上汇总（跨包判据、写回未用依赖）
    → global-checks                                # 全仓判据（10 组：文档 / 部署值 / SQL / 目录名 / repository / 夹具 / 端点与面 / remote 读挂 / zephyr-app 上游包白名单 / 生成物与源一致）
```

文档判据那一步同时扫源码注释里引用的仓内文档：`comment-dead-ref`（注释里带 `/` 的路径按文件目录逐级向上到仓库根解析，裸 `<name>.md` 只在记录 / 规范命名时算引用）与 `comment-scratch-ref`（不得引用 `.scratch`）；
扫 `.ts` / `.tsx` / `.mjs` / `.js` 的 AST 注释，排除 `vendor/deepseek-harness/**` 与首行 `@generated` 的生成物（`audit/comment-refs.ts`，用例在 `audit/__tests__/comment-refs.spec.ts`）。

**包范围**：`pnpm -r --filter ./packages/*/*`，即 `packages/<层>/<包>` 的全部工作区包。**不含** `vendor/**`（上游只读副本）、
`devpackages/**`（工具链自己）、`apps/**`（装配清单）——它们的清单与源码不参与逐包判据；`apps/**` 只透过端点认领差集与上游装配差集被读到。

**`--filter` 不缩小 audit 的扫描范围**（audit 不认它；它只在 `devkit build` 生效）。要单包跑判据，进包目录直接跑脚本（走同一内核）：
`cd packages/agent/dsh-xxx && node ../../../devpackages/devkit/src/audit/package-audit.ts`。

**空输入即失败**：没有包报告、或全部包被跳过，汇总器都按「判据没跑起来」退出 1——「全绿」不许由「什么都没扫」得到。

## 接缝

- **生成物（定义权地图与设计目录）**（`docs/glossary-map.ts` / `docs/contents.ts`）：前者从各 `.agents/GLOSSARY.md` 生成 `.agents/GLOSSARY-MAP.md`（词条 / 定位 / 定义处链接），后者从各 `.agents/designs/*.md` 的 H1 与首屏 `上行：` 行生成每个含设计的 `.agents/CONTENTS.md`（上行指谁 = 谁的孩子；根那份从根篇起全树）；`audit/docs-links.ts` 对首行 `@generated` 的文档只判死链、不按人工写作判据。主题生成物（`tokens.generated.ts` + `theme-values.generated.ts`）的与源一致判据在 `audit/theme-generated.ts`（守两份，`GUARDED_THEME_GENERATED_PATHS`；解析与渲染的家是 `@local/theme-generator`；没有 `vendor/` 树时跳过；用例 `devpackages/theme-generator/src/__tests__/theme-tokens.spec.ts`）。
  用例：`docs/__tests__/glossary-map.spec.ts`、`docs/__tests__/contents.spec.ts` 与 `audit/__tests__/docs-links.spec.ts` 的生成物用例。
- **审计内核**（`audit/kernel.ts` / `audit/report.ts`）：判据在进程内被调用（`auditPackage` / `summarizeAudit` / `runGlobalChecks`），
  报告骨架与「判据没跑起来不算通过」只在 `report.ts`；空扫描判失败、逐包事实 → 汇总报告同源。
  用例：`audit/__tests__/kernel.spec.ts`（`package-audit.spec.ts` 走脚本入口验同一内核）。
- **清单面**（`workspace/manifest.ts`）：发布集合成员、开发态与发布态出口表、`private` 分档只由它解释（发布 / 验收 / 审计 / 构建都从这里读），
  `publishConfig.exports` 覆盖顶层 `exports` 的缺键只有 `missingPublishedExports` 一处实现（审计 `publishExportGaps` 与验收 `coverageProblems` 同源）。
  用例：`workspace/__tests__/manifest.spec.ts` 与 `audit/__tests__/package-audit.spec.ts` 的发布态覆盖用例。
- **清单写回**（`package-exports.ts`）：`writeBuildManifest` 直接吃「入口 → 产物文件」的表（`entries` / `artifacts` / `clientEntry` / `bin` / `bundle.rows`），
  用例在临时目录里造一份最小 `package.json` 喂给它，不跑真构建（`package-exports.spec.ts`）；产物齐没齐与 `private` 分档是它的分支。
- **入口推导**（`compile.ts` 的 `planOf`）：用例在临时目录里造包（写 `exports`、`src/dsh-bundle.ts` 与 `bin`），断言推导出的 `entries` / `client` / `bundleSource`，不跑 rolldown（`plan.spec.ts`）。
- **patch 的表达式节点**（`patch-expr.ts`）：`jsExpr` 只剥函数源码外壳、不求值；`renderPatch` 认 `{ __jsExpr }` 并写 `!!js <表达式>`（嵌在对象 / 数组里也照写），
  静态值仍是一行 JSON。判据到「产物里出现 `!!js`、且不出现 `!js`」为止——求值是上游 Loader 的事，本层不 import 上游（见[工具链层的红线](../../../AGENTS.md)）。
- **client 打包**（`cordis-client.ts`）：真跑 rolldown，产物在 js 运行时里执行一遍再看注入的 `<style>` 与 class 映射；这一层用 happy-dom，靠**文件名**选环境
  （`css.spec.dom.ts`），不写 `// @vitest-environment` 文件头——环境由 `vitest.config.ts` 的 projects 按后缀分。
- **样式与资产**（`css.ts` / `assets.ts`）：`url()` 的处理用 `@supports` 内层 + `mask` 简写的样式文本钉住（正则最容易漏的形状）；资产两条策略各一条用例。 `.css.ts`（vanilla-extract）与 `import.meta.glob` 的展开由 `vanilla-css.ts` / `import-meta-glob.ts` 两份插件挂进单包构建与 client 打包，与 `zephyr-dev` 的同名文件逐字同形；`import.meta.glob` 的调用识别是逐字符扫描（跳过字符串 / 模板串 / 注释 / 正则，只在代码区认调用——字符串里的同形文本是数据）；用例 `vanilla-and-glob.spec.ts`（`.css.ts` 编译成 class 名 + 内联注入、`import.meta.glob` 展开成静态 import 映射 / 懒加载，产物不残留）；联邦链与 dev 链的同一批用例在 `zephyr-dev` 的 `compile.spec.ts` / `bundle.spec.isolate.ts`。
- **转译器注入的 helper**（`compile.ts` 的 `INJECTED_RUNTIME` / `hostBuildOptions`）：真跑一次 rolldown 打一份带 legacy 装饰器的 fixture，再用**干净环境的 node 子进程**加载产物。
  两处坑：fixture 得自带 `tsconfig.json`（legacy 开关只在 tsconfig 里，`target/**` 被根 tsconfig 排除）；子进程不能继承 vitest 的 `NODE_PATH` 与 `NODE_OPTIONS`。
  对照组（同一注入被外置）必须报 `Cannot find package`——它是上面那条的分母，删了等于没判。
- **与上游名单对齐**（`client-inline-safe.spec.ts`）：直接读上游 `tsdown.client.ts` 的 `INLINE_SAFE` 逐项比对。路径按文件位置解析，不依赖 cwd；上游换形状时这条会红，那是信号。
- **示例口径（lint 与非生产目录）**：`zephyr-faces/examples-need-package-name` 判 `__examples__` 不得跨目录相对 import（`lint/zephyr-faces.ts`，`lint/__tests__/zephyr-faces.spec.ts`）；非生产目录判定（`__tests__` / `__examples__` 同档）只有 `audit/rules.ts` 的 `isNonProductionPath` 一处，`audit/__tests__/rules.spec.ts` 钉住。
- **双断言（`as unknown as`）不在 audit 里**：由 lint 规则 `typescript/no-unsafe-type-assertion` 守，`just lint` 是唯一入口；别把它做成 audit 的一条判据。

## 不许

- 不为过验收放宽断言（跳过用例、缩覆盖、改断言迁就实现）。`package-exports` 那条「产物没齐就不写」的用例删掉，等于把「清单写一半」放回来。
- 不在用例里手写一份「期望的清单」再喂回生成器：断言对着**行为**（产物齐了写什么、不齐写不写），不对着实现。
- 不给判据加豁免表或数字基线：一处命中就说明代码该改，见[审计判据](./AUDIT_RULES.md)的「零容忍」。
