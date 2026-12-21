# packages/boot —— 引导域

`dsh-oxc-node` 是 Node 的 TS 运行时入口：注册 module hooks，让 `node_modules` 下的 `.ts` / `.tsx` 直接跑（源码面消费）。
门面见[包的用法](./dsh-oxc-node/README.md)，版本线、转译约定与冒烟口径见
[loader 与 oxc 版本线](./dsh-oxc-node/.agents/designs/20261114-loader与oxc版本线.md)。

## 谁负责

本层 owner 是本文件，管 `packages/boot/**`。壳与宿主按路径取用它；能力包不依赖它。

## 红线

1. **只有 `register.mjs` 一个文件**：只注册 `registerHooks`，没有导出；`files` 只带 `register.mjs`，`exports` 只有 `.` → `./register.mjs`（不产 `dist`）。
2. **版本线同 minor 且走 catalog**：`oxc-transform` 与 `@oxc-project/runtime` 锁同一条 minor，版本只在 `pnpm-workspace.yaml` 的 catalog；
   升级 / 降级必须同笔改 `register.mjs` 的 API 名（`transformSync`）。
3. **一律按 ESM 交回 Node**：`.ts` / `.tsx` 都不看包自己的 `type`；runtime helper 的 specifier 改写成 ESM 文件的绝对 URL 并显式声明格式。
4. **不拥有编译缓存与 target 部署值**：`target` 写死 `es2022`、`decorator: { legacy: true }`；要变就改代码，不加配置项。

## 判据

1. 两条依赖同 minor（在本包目录里跑）：`node -p "require('oxc-transform/package.json').version + ' ' + require('@oxc-project/runtime/package.json').version"`。
2. 同步入口存在：`node -e 'if (typeof require("oxc-transform").transformSync !== "function") throw new Error("no transformSync")'`。
3. 冒烟：`node --import ./packages/boot/dsh-oxc-node/register.mjs --input-type=module -e "await import('./packages/agent/dsh-agent/src/index.ts')"` 退出码 0，stderr 无 `CONFIGURATION_FIELD_CONFLICT`。
4. 结构与风格：`just lint`。

## 记录

记录在[本包记录树](./dsh-oxc-node/.agents/)；设计目录见[本包设计目录](./dsh-oxc-node/.agents/CONTENTS.md)；格式与 home 见[仓库根规则](../../AGENTS.md)。
