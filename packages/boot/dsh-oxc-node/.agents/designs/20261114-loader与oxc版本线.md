# loader 与 oxc 版本线

状态：已实现——`oxc-transform` 与 `@oxc-project/runtime` 锁同一条 minor，loader 用 `transformSync`，`.ts` 与 `.tsx` 同等处理。
上行：[框架层](../../../../zephyr/.agents/designs/20261113-框架层.md)
关联：[ADR 开发与桌面消费上游源码面而非 lib 产物](../../../../../.agents/adrs/20261010-开发与桌面消费上游源码面而非lib产物.md) · [桌面两包与单进程壳](../../../../zephyr-desktop/.agents/designs/20261110-桌面两包与单进程壳.md) · [引导域规则](../../../AGENTS.md)

## 背景与问题

Node 的内建 type stripping 不碰 `node_modules` 里的 `.ts`，壳与宿主又要直接跑源码面的包。约束：`registerHooks` 的 load 钩子必须同步返回；版本只在 `pnpm-workspace.yaml` 的 catalog。范围：本包的依赖版本线约束、loader 的转译约定（target / 装饰器 / helper 改写）与冒烟口径。非目标：Node 的 type stripping 策略；`@oxc-node/core` 的行为；产物构建链（rolldown / tsdown）。

## 现状事实

1. **依赖**：`oxc-transform` 与 `@oxc-project/runtime` 都写 `catalog:`；版本只在 `pnpm-workspace.yaml`。定位：`packages/boot/dsh-oxc-node/package.json`。
2. **导出面**：`register.mjs` 只做注册、没有导出；包的 `exports` 是 `".": "./register.mjs"`。定位：`packages/boot/dsh-oxc-node/register.mjs`。
3. **转译约定**：`target: "es2022"`（顶层 await 保得住、装饰器在这里降级）、`decorator: { legacy: true }`、`sourcemap: false`、`cwd: tmpdir()`；helper 用默认 Runtime 形态，`@oxc-project/runtime/helpers/*` 的 specifier 被改写成该包 `src/helpers/esm/*.js` 的绝对 URL。
4. **装饰器告警的处置**：根 `tsconfig.json` 的 `experimentalDecorators: true` 与 `decorator.legacy` 声明同一件事，逐文件打印 `CONFIGURATION_FIELD_CONFLICT`；`cwd: tmpdir()` 让它就近读不到仓库根那份，legacy 仍由选项显式给（对 `node_modules` 里的 `.ts` 同样成立）。
5. **排查开关**：`DSH_TS_DEBUG=1` 时把「挂上 / 转译了哪个」打到 stderr，平时安静。
6. **事故类**（本设计要防的）：依赖被降级（`^0.154.0` → `^0.75.0`）而 `register.mjs` 没跟着改，症状是启动期一句 `SyntaxError: The requested module 'oxc-transform' does not provide an export named 'transformSync'`。

## 设计与边界

1. **版本线**：`oxc-transform` 与 `@oxc-project/runtime` 同一条 minor，版本只在 `pnpm-workspace.yaml` 的 catalog、包清单写 `catalog:`——helper 的 specifier 形态与 native binding 都随大版本一起动。
2. **同步入口**：用 `transformSync(filename, source, options)`（同步 native 绑定）——`registerHooks` 的 load 钩子必须同步返回。
3. **API 名跟着依赖版本线**：0.75 只有 `transform`，0.154 有 `transformSync`；降级 / 升级必须同笔改 import 与调用点——依赖降级的代价不在语义，而在一句 `SyntaxError`。
4. **一律按 ESM 交回 Node**：`.ts` / `.tsx` 都不看包 `type`——这条链要跑的源码面（`exports` 指 `src` 的包）都是 ESM，按包类型判会把 ESM 当 CJS 载入。
5. **冒烟口径**：经 `register.mjs` 直接加载 `agent` 包入口（`packages/agent/dsh-agent/src/index.ts`）退出码 0——报错会精确停在那句具名导入上。
6. **helper 的格式显式声明**：`@oxc-project/runtime/src/helpers/esm/` 下的文件按 ESM 声明格式——那个包的 `type` 是 `commonjs`，不声明就会被当 CJS 解析（`Unexpected token 'export'`）。
7. **出错时逐条打 stderr 再抛**：把 oxc 的 `errors` 逐条打到 stderr 再抛——上游会把它吞成一句 `failed to import`。
8. **sourcemap 关着**；`map` 存在时以 data URL 附在代码末尾——两种形态都带上，栈里才指向原文件。

```mermaid
flowchart LR
  Node["Node 的 load 钩子"] --> Reg["register.mjs"]
  Reg --> Oxc["oxc-transform transformSync"]
  Reg --> Runtime["@oxc-project/runtime<br/>src/helpers/esm/*.js"]
  Reg --> Out["ESM 源码 + sourcemap"]
```

1. **loader（`register.mjs`）** 拥有：「把 `.ts` / `.tsx` 变成 Node 能吃的 ESM」「helper specifier 的绝对化」「给 helper 的 ESM 源码显式声明格式」；不拥有：编译缓存、target 的部署值（写死 `es2022`，要变就是改代码）；依赖方向：→ Node 的 `registerHooks` 契约与 `oxc-transform` / `@oxc-project/runtime`（版本走 catalog），被壳与宿主按路径取用，不依赖能力层；接缝：转译入口（文件名 + 源码 → 代码，纯函数式、无状态）。

## 接口与契约

1. **转译入口**：`transformSync(filename, source, options)`——`target: "es2022"`、`decorator: { legacy: true }`、`sourcemap: false`、`cwd: tmpdir()`；输入是文件名 + 源码，输出是代码（`map` 存在时以 data URL 附在代码末尾）；纯函数式、无状态。
2. **`registerHooks` 同步约束**：load 钩子必须同步返回——所以入口用同步 native 绑定的 `transformSync`；`register.mjs` 只做注册、没有导出，包的 `exports` 只有 `".": "./register.mjs"`。
3. **helper specifier 与格式声明**：`@oxc-project/runtime/helpers/*` 的 specifier 改写成该包 `src/helpers/esm/*.js` 的绝对 URL；`@oxc-project/runtime/src/helpers/esm/` 下的文件按 ESM 声明格式（那个包的 `type` 是 `commonjs`，不声明就会被当 CJS 解析）。
4. **错误输出**：出错时把 oxc 的 `errors` 逐条打到 stderr 再抛（上游会把它吞成一句 `failed to import`）。
5. **`DSH_TS_DEBUG` 开关**：`DSH_TS_DEBUG=1` 时把「挂上 / 转译了哪个」打到 stderr，平时安静。
6. **配置要求**：版本只在 `pnpm-workspace.yaml` 的 catalog，包清单写 `catalog:`；API 名跟着依赖版本线（0.75 只有 `transform`，0.154 有 `transformSync`）。

契约变更：无。

## 行为与边界

1. `.ts` / `.tsx` 一律按 ESM 交回 Node（包 `type` 不参与判定），`node_modules` 下的同样处理。
2. `@oxc-project/runtime/src/helpers/esm/` 下的文件按 ESM 声明格式：不声明就会被当 CJS 解析（`Unexpected token 'export'`）。
3. 出错时把 oxc 的 `errors` 逐条打到 stderr 再抛：上游会把它吞成一句 `failed to import`。
4. `sourcemap` 关着；`map` 存在时以 data URL 附在代码末尾（两种形态都带上，栈里才指向原文件）。
5. `DSH_TS_DEBUG=1` 的排查输出走 stderr，默认安静；它不改变转译结果。

## 验收与验证

1. 两条依赖在同一条 minor（[引导域规则](../../../AGENTS.md) 判据 1）。
2. 同步入口存在：`oxc-transform` 的导出里有 `transformSync`（[引导域规则](../../../AGENTS.md) 判据 2）。
3. loader 冒烟：经 `register.mjs` 直接加载 `agent` 包入口退出码 0（[引导域规则](../../../AGENTS.md) 判据 3；口径见决定 5）。
4. 装饰器不告警：冒烟加载 `agent` 包入口与带装饰器的 `node_modules/@morlay/zephyr/src/token.ts`，两条 stderr 里 `CONFIGURATION_FIELD_CONFLICT` 计数都是 0。
5. 桌面链路：起桌面走到「已装配 N 行」+ `[web] GET / → 200`；剩下的失败只有沙箱（`SingletonLock: Operation not permitted`、GPUCache EPERM）。
6. 结构与风格：`just lint`（[引导域规则](../../../AGENTS.md) 判据 4）。

## 取舍

1. **跟着 0.75 改代码用 `transform`**：否掉——0.75 与 `@oxc-project/runtime 0.154` 不同线，helper 形态与 binding 都不配套；恢复依赖才是原状。
2. **两种 API 名都试**：否掉——一个入口两种名字会让版本线彻底失去约束，下次升级还是靠猜。
3. **去掉 `decorator.legacy`、靠仓库 tsconfig 的 `experimentalDecorators`**：否掉——`node_modules` 下的 `.ts` 没有祖先 tsconfig，去掉选项后它们的 legacy 装饰器不再降级，这正是要显式写 legacy 的理由。
4. **改用 `@oxc-node/core`**：否掉——它的 target 没法配（默认低到不支持顶层 await），初始化还要 `new Worker()`，Electron 的 V8 平台不支持。
5. **改用内建的 `stripTypeScriptTypes`**：否掉——只有 `strip` 模式，处理不了 `enum` / `namespace` / 参数属性。

## 风险、已知限制与未决问题

1. **已知限制**：不锁死 patch 版本（`^0.154.0`）——minor 内 API 名稳定，锁死只会让安全更新进不来。
2. **已知限制**：沙箱 EPERM 与 loader 无关（`SingletonLock` / GPUCache）——归桌面侧，见[桌面两包与单进程壳](../../../../zephyr-desktop/.agents/designs/20261110-桌面两包与单进程壳.md)。
3. **已知限制**：不做编译缓存——`load` 钩子的契约是同步返回，缓存要自己管失效，收益不足以抵复杂度。
4. **未决问题**：「依赖版本线 + loader 冒烟」要不要挂进 `just lint` / CI——现在只有[引导域规则](../../../AGENTS.md)的判据，靠人记；谁来定：本包 owner。
