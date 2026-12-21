# packages/zephyr-desktop —— 桌面域

> 判断一个东西属不属于这里，只问一句：**它是「桌面命令与打包」，还是「Electron 壳」？**
> 都不是 → 不属于这里：启动器与命令内核归框架层（[框架层规则](../zephyr/AGENTS.md)），装配清单归装配层（[装配层规则](../../apps/AGENTS.md)）。

两个包：`zephyr-desktop-bundle`（CLI 插件：`desktop dev` / `desktop bundle` 命令与打包）与 `zephyr-desktop-shell`
（Electron 壳：窗口、菜单、单实例、导航、preload 桥、宿主装配、生命周期）。边界原文见
[桌面两包与单进程壳](.agents/designs/20261110-桌面两包与单进程壳.md) 与
[桌面壳功能面](./zephyr-desktop-shell/.agents/designs/20261111-桌面壳功能面.md)。

## 谁负责

本层 owner 是本文件，管 `packages/zephyr-desktop/**`；跨域只报不改。

## 红线

1. **两个依赖面不混**：`electron` / `electron-builder` 只作可选 peer（`peerDependencies` + `peerDependenciesMeta`），
   打包时动态 import，缺了报明确的 `CliError`；壳与插件互相不把对方的依赖带进自己的依赖图。
   判据：`rg -n '"electron(-builder)?"' packages/zephyr-desktop/*/package.json` 只命中 `peerDependencies` 与 `peerDependenciesMeta`。
2. **部署值一处算**：应用根与 userData 的算法只在 `zephyr-desktop-bundle/src/desktop-dirs.ts`；壳只 `app.setPath`，不自己拼 appData。
   判据：`pnpm exec vitest run packages/zephyr-desktop/zephyr-desktop-bundle/src/__tests__/desktop-dirs.spec.ts`。
3. **每次 bundle 都重建，壳与 dev 同一条 `devkit build` 链**：不写第二份入口清单；打包前 `dist/preload.mjs` 必须进应用目录。
   判据：`rg -n 'tsdown|rollup|esbuild' packages/zephyr-desktop` 零命中。
4. **单实例不装配第二份宿主**：拿不到锁就聚焦已有窗口后退出。窗口状态是用户数据（`<userData>/window-state.json`），
   配置里的 `desktop.window` 只当第一次启动的尺寸。
5. **形态差异只走外部环境**：`ZEPHYR_DESKTOP_*` 是壳唯一的形态开关，中间逻辑不为形态分叉。

## 判据

1. 两包回归：`pnpm exec vitest run packages/zephyr-desktop`。
2. 结构与风格：`just audit`（值面 / 部署值读点 / 层方向）与 `just lint`。
3. 真机（人工门）：`just custom desktop` 起窗口、`just custom bundle` 出 `.app` 并能启动（看什么见[如何验证](./.agents/standards/HOW_TO_VERIFY.md)）。

## 记录

层记录在 [`.agents/`](./.agents/)：设计 [桌面两包与单进程壳](./.agents/designs/20261110-桌面两包与单进程壳.md)、[桌面功能面](./.agents/designs/20261114-desktop功能面.md)，规范[如何验证](./.agents/standards/HOW_TO_VERIFY.md)，债 [`debts/`](./.agents/debts/)，词表在[桌面术语表](./.agents/GLOSSARY.md)，设计目录见[本层设计目录](./.agents/CONTENTS.md)。包级记录在各包 `.agents/`（壳的设计与 ADR：桌面壳功能面 / 内嵌浏览器面板 / 开发者模式与主进程 Inspector；bundle 的设计与 ADR：打包链与部署值）。格式与 home 见[仓库根规则](../../AGENTS.md)。
