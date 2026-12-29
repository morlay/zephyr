# packages/dsh-bundle —— bundle 层

> 判断一个东西属不属于这一层，只问一句：**它是不是「把我们的扩展反向转换成 dsh 能装的插件」的那层翻译？**
> 是 → 这里。不是 → 扩展归 [`packages/agent-ex/`](../agent-ex/AGENTS.md)，机制归 [`packages/zephyr/`](../zephyr/AGENTS.md)，业务归 [`packages/agent/`](../agent/AGENTS.md)。

本层把扩展的行与浏览器面**反向**转换成 dsh 的插件：`dsh.bundle.patch`（宿主行声明）与 `dsh.client`（浏览器半声明）两份声明喂给 dsh 的 Loader。
**只声明与接线，不实现业务** —— 域契约、默认实现、装配机制、部署值都不归这里。四个包各转一个扩展，目录名 = 包名去 scope：
`better-session` → `@morlay/session-rdb`，`dsh-agent-use-profile` → `@morlay/agent-use`，
`dsh-configurable-sandbox-profile` → `@morlay/configurable-sandbox`，`dsh-session-mode-profile` → `@morlay/session-mode`。
门面只有 [`better-session`](./better-session/README.md) 一份；其余三个包的事实只在包清单与行入口里。
插件页的详情文档是每个包的 `docs/DETAIL.md`（en）与 `docs/DETAIL.zh.md`（zh），`locale/*.json` 的 `meta.detail` 指过去；icon 是包根 `icon.svg`（36×36 彩色）。

## 四条红线

1. **不实现业务。** 一个 bundle 的 `src` 只有 `dsh-bundle.ts`（行入口）与 `dsh-bundle.client.ts`（浏览器半入口，没有就不建）；
   行来自扩展包的 `provideXxx()`，这里不写服务、不写契约、不写 class。
2. **一个 bundle 只转一个扩展。** 不许一个 bundle 装两个扩展，也不许 import 别的扩展包 —— 那会让「装谁」变成一条隐式依赖。
3. **上游只取一处：dsh 自己的 home。** dsh 的 profile 里没有部署参数的装配面，所以 `AppEnv` 的 `dataDir` / `profileDir`
   由这里用 `@deepseek-ai/dsh-home-paths` 的 `dshHomePath()` 给；除此之外不引任何 `@deepseek-ai/*`、不读 `process.env`。
4. **`inject` 只列本 bundle 之外的服务。** 列上自己发布的服务 = 等自己 = fiber 永远不激活，没有报错、功能静默缺失。

## 判据（可执行的那部分）

**只声明与接线**：

```sh
rg -n '^\s*(export\s+)?(default\s+)?(abstract\s+)?class\s|\bimplements\s+[A-Z]' packages/dsh-bundle -g '*.ts' -g '!**/__tests__/**'   # 必须零命中（用例里的替身类不算）
# 只认「声明一个类 / 实现一个接口」：泛型约束（`P extends ClassProvider["provide"]`）不算，别把它写进判据。
ls packages/dsh-bundle/*/src/*.ts                                     # 只许上面两种文件名
```

**一个 bundle 一个扩展**（目录名 = 包名去 scope，`just audit` 判）：

```sh
rg -n 'from "@morlay/(agent-use|session-rdb|session-mode|configurable-sandbox)' packages/dsh-bundle -g '*.ts'
# 逐行核：每个命中行的包名必须是所在 bundle 那一个扩展；出现第二个扩展包名即违规。
```

**上游只许 dsh 的 home**：

```sh
rg -n 'from "@deepseek-ai/' packages/dsh-bundle -g '*.ts'   # 只许 @deepseek-ai/dsh-home-paths
rg -n 'process\.env' packages/dsh-bundle -g '*.ts'          # 必须零命中
```

**两份声明成对**（`dsh.client` 只在该包有 `clientProviders()` 时存在）：

```sh
grep -c '"patch":' packages/dsh-bundle/*/package.json      # 每个 1
grep -l '"client":' packages/dsh-bundle/*/package.json     # 与下一条的包集合相同
ls packages/dsh-bundle/*/src/dsh-bundle.client.ts | wc -l   # 与上一条的包集合相同
```

**自足**：`pnpm exec vitest run packages/dsh-bundle` —— `clientProviders()` 能单独 boot，缺口只落在上游 client 行会提供的服务上，`inject` 正好覆盖这些缺口且与自装不相交（`src/__tests__/self-sufficiency.spec.ts`）。

## 记录

这一层没有 `.agents/`。事实在五处：[系统设计的分层图](../../.agents/designs/20260917-系统设计.md#设计与边界)（依赖箭头、bundle 行的拥有 / 不拥有）；
每份 [行入口](./better-session/src/dsh-bundle.ts) 与 [浏览器半入口](./better-session/src/dsh-bundle.client.ts) 的头注（patch 行 / client 行、`inject` 为什么只列外部服务）；
各包 `package.json` 的两份声明；`self-sufficiency.spec.ts` 的头注；每个包的 `docs/DETAIL*.md`（插件页展示的说明，与 `locale` 的 `meta.detail` 成对改）。要立层设计就用 `packages/dsh-bundle/.agents/designs/`；记录格式与 home 见[仓库根规则](../../AGENTS.md)。
