# 包的清单与出口

包的 `package.json` 是构建写回的面：`exports` / `publishConfig.exports` 由 `devkit build` 按入口与产物写回，
**手改会被下一次 `just build` 覆盖**。生成规则见[设计 构建与审计](../../devpackages/devkit/.agents/designs/20261118-构建与审计.md)，
发布集合、版本与通道见[设计 npm 发布线](../designs/20261118-npm发布线.md)。

## 出口形态

- **发布形态**：有 TS 源码入口的包统一产物包（`dist` + `.d.mts`）；`@morlay/dsh-oxc-node` 保持手写 `register.mjs` 单文件；
  `devpackages/**` 私有、只出源码，`@local/*` 不进发布清单。
- **按面开出口，不凑数**：出口键写成 `"./<面>"`，面名是 contract / endpoint / server / ui / testing；谁有消费方谁开，
  testing 面只给测试用。**`package.json` 出口每个包都有**（`import.meta.resolve("<包名>/package.json")` 靠它）。
- **一个面一个入口文件**：`./server -> src/server/index.ts`、`./ui -> src/ui/index.ts`、`./testing -> src/testing/index.ts`，
  以此类推。加面 = 加入口文件 + 清单同笔改；入口由 `devkit build` 从 `exports` 推导，**没有第二份入口清单**
  （包内不挂 `tsdown.config.ts` 与 `build` 脚本）。判据：`just build` 后产物目录有同名文件，包内测试按包名解析得到。
- **入口只 re-export**：入口里出现实现或定义就是放错了位置。
- **同一个包不能有两份构建入口清单**：两条链的入口集不同就会分叉，后果是「一条路径好、另一条静默坏」。
  判据：`rg -n 'tsdown|rollup|esbuild|webpack' <包目录>` 出现第二份配置，要么删，要么让它从同一份 `exports` 推导；
  跨包的第二条链也必须调同一个 `devkit build`。
- **`publishConfig.exports` 是整体替换**：键集合必须覆盖顶层 `exports` 每个键（外加 `./package.json` 与只发布态入口），
  漏一个键就是发布包少一个面；`private: true` 的包只写 `exports`，不写 `publishConfig` / `engines.dsh`。

## 浏览器半的两种出口

`./ui` 是**纯 ESM** 面（zephyr 前端装配用）；`./client` 只给 dsh 插件（有前端的包）。两者并存，不互相替代；
node 专属实现与宿主 service 留在包根——包根只出宿主面时，浏览器半只引它的 `./contract` / `./endpoint`。

## bundle 包（dsh 行入口）

固定目录形态，**不开源码出口**：`src/dsh-bundle.ts` 具名导出 `name` / `inject` / `apply` 与 `rows`，浏览器半是固定文件
`src/dsh-bundle.client.ts`。没有 `src/index.ts`——包根就是 `dsh-bundle.ts` 的产物，清单里 `exports` 是空对象。

- 发布态出口由 `devkit build` 写进 `publishConfig.exports`：`.` → `{ "default": "./dist/index.mjs" }`（**没有 `types`**）、
  `./package.json`、`./cordis.patch.yml` → `./dist/cordis.patch.yml`；有浏览器半时加 `./client` → `{ "default": "./dist/client.cjs" }`，
  包根有 `locale/en.json` 时再加 `./locale/*.json`。
- **`dsh.bundle.patch` 指产物里的 patch**（`{ "patch": "./dist/cordis.patch.yml" }`），不是包根下的源文件。
  判据：`just build` 后 `dist/cordis.patch.yml` 存在，清单指向它。
- 开发态只走 `provideXxx()` 清单，不从 bundle 包的产物装配。

## 随包走的插件面

- **`icon` 与 `locale/<lang>.json` 是手写字段**（构建不写它们）：顶层 `"icon": "./icon.svg"`，`locale/zh.json` / `en.json`
  写 `meta.title` / `meta.description`，两样都进 `files`。入口是上游
  [读插件元信息的实现](../../vendor/deepseek-harness/packages/boot/app-boot/src/package-meta.ts)：`<包>/locale/en.json` 走 exports
  解析后读同目录全部字典，`icon` 按清单相对路径直接读文件（SVG / PNG / JPEG / WebP，≤256 KiB）。
  没有 `docs/` 就不写 `meta.detail`，也别造空目录。
- **应用图标随包走**：`icon.svg` 在应用包根、`files` 里带上，`zephyr.config.ts` 的 `desktop.icon` 指向它。
- **`engines.dsh` 只写在发布包上**（`private` 不是 `true`；`@morlay/dsh-oxc-node` 没有 TS 入口也不写）：范围与
  [版本与工具链](../../mise.toml) 的 `DEEPSEEK_HARNESS_VERSION` 同源，跨 major.minor 就换新范围。
- **发布包带 `prepublishOnly`，内容调 `devkit build`**：`"prepublishOnly": "pnpm exec devkit build --filter <包名>"`。
  判据：`just audit` 的「发布包带 prepublishOnly 且调 devkit build」。

## 依赖声明

- **版本只有两种写法**：`workspace:^`（跟随工作区里那份）或 `catalog:`（引用 `pnpm-workspace.yaml` 的 catalog）。
  写死范围（`^1.2.3` / `5.x` / `*`）等于给版本开第二处 home——升级要逐包改，同一个依赖还会在包里漂成不同范围。
  判据：`just audit` 的「依赖声明」。
- **版本锁定与理由写在 catalog 条目上**：catalog 是版本的唯一 home，`overrides` 只写 `catalog:`，不在 overrides 里出现第二份范围。
- **不重复别人已经声明的**：根 `devDependencies` 里有的包（`vitest` / `react` / `@types/node` …）子包不再写；
  本包 `peerDependencies` 里有的，也不在 `devDependencies` 再写一遍——`autoInstallPeers` 会把 peer 装进根。
- **运行期用到什么就声明在运行期面**：源码 `import` 的包进 `dependencies`；宿主必须提供、我们不 import 的契约进
  `peerDependencies`；只在测试里用的进 `devDependencies`。
- **声明未用就是死依赖**：`just audit` 报「声明未用」；AST 看不见的五类（自引用、`@types/*`、清单的 scripts 字段、
  清单其它字段、生成物运行时）由 `keepReason` 保下，想放宽先改[判据表](../../devpackages/devkit/src/audit/rules.ts) 与它的用例。
- **转译器注入的 helper 不声明、由构建内联**：rolldown 的 oxc 降级 legacy 装饰器时现写一条
  `@oxc-project/runtime/helpers/*` 的 import，源码里没有它；`devkit build` 打进产物，发布包不声明它
  （消费方装不到就是启动即 `Cannot find package`）。
- **包内测试走包名**（`@morlay/<包>/<面>`）：测试是唯一每次 CI 都跑的消费方，它顺带守住 `exports`；自引用因此在
  `devDependencies` 里写自己的包名（`keepReason` 认这个理由）。
- **上游依赖不进装配面**：应用只声明它自己 import 的包与按字符串引用的包（`remoteDescriptor("<包名>")` 这类），
  其余由提供方声明。
