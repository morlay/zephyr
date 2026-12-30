# Zephyr

## 这是什么

Zephyr 是 DeepSeek Harness（DSH）的插件工作区：我们在 cordis 插件层扩展上游，不改它的源码——`vendor/` 里是一份按版本
锁定的只读上游副本（`@deepseek-ai/*`），我们只加插件、settings namespace 与本地 patch。产出四类包：框架（强类型 DSL 与
装配内核）、域能力、扩展、装配；再由 bundle 层把这些扩展反向翻成 dsh 能直接装的插件。

## 能做什么

1. **强类型 cordis DSL 与装配内核**：令牌、装配清单、生命周期与预检——一个应用用几十行清单就能装起来。
2. **域能力包**：每个域一个包，按 `contract`（契约）/ `endpoint`（远端端点）/ `server`（宿主实现）/ `ui`（浏览器半）分面。
3. **扩展**：同一令牌换掉默认实现，或往既有装配面追加行。
4. **bundle**：把扩展反向翻译成 dsh 能装的插件声明（行声明 `dsh.bundle.patch` + 浏览器半声明 `dsh.client`）。
5. **桌面**：Electron 单进程壳与桌面命令树。
6. **工具链**：devkit（构建 / 结构性审计 / 发布线）、contract-generator、typert-generator、theme-generator、dts-prepare。

## 安装

`pnpm install`。Node 与 pnpm 的版本由 `mise.toml` 给（`node = "26"`、`pnpm = "12"`）。

## 快速上手

```sh
just --list       # 全部命令
just test         # 全量测试
just build        # 全量构建
just custom dev   # 本地起应用（示例工作区）
just gallery dev  # 组件陈列与主题预览（预览 app：三页陈列 + theming）
just custom build # 打整装产物
```

## 仓库结构

- **`packages/zephyr/`**：框架——cordis 的强类型 DSL 与装配内核、宿主与浏览器框架、启动器。
- **`packages/agent/`**：能力——每个域一个包（契约 / 端点 / 宿主实现 / 浏览器半）。
- **`packages/agent-ex/`**：扩展——换掉默认实现，或往既有装配面追加行。
- **`packages/dsh-bundle/`**：bundle——把扩展反向翻译成 dsh 能装的插件声明。
- **`packages/zephyr-desktop/`**：桌面——Electron 壳与桌面命令树。
- **`packages/boot/`**：引导——TS 运行时 loader（`node --import` 注册 module hooks）。
- **`apps/`**：装配——部署清单与部署值（`zephyr-custom` 从源码装，`ui-gallery` 是最小预览 app、自带三页陈列，`dsh` 验发布线）。
- **`devpackages/`**：工具链——devkit（构建 / 结构性审计 / 发布线）、contract-generator、typert-generator、theme-generator、dts-prepare。
- **`vendor/deepseek-harness/`**：上游——按 `mise.toml` 版本锁定的只读源码副本。

## 发布形态

`packages/**` 发布到 npm（CI 在版本 tag 上发布）；`devpackages/**` 与 `apps/**` 不发布。发布只走 `just publish-npm`
（本地默认落本地模拟 registry，显式 `--registry` 发 npmjs），细节见[如何验证](./.agents/standards/HOW_TO_VERIFY.md)的「失败、发布与破坏性命令」。

## 深入

1. 维护者先读[仓库根规则](./AGENTS.md)：域与 owner、一个事实写哪个 home。
2. 为什么这样分层与装配见[系统设计](./.agents/designs/20260917-系统设计.md)；各层 `.agents/` 里 `designs/` 写取舍，`adrs/` 写难逆决定，
   `debts/` 记等外部（等别的目录要改）的债，事实在 vendor 的债住 `vendor/.agents/debts/`。
3. 每个包的门面与用法看它自己的 `README.md`；想跟上游演进看[上游同步](./.agents/skills/zephyr-upstream-sync/SKILL.md)。

## 状态

上游 DSH 处于 pre-release，版本锚点在 `mise.toml` 的 `DEEPSEEK_HARNESS_VERSION`，本仓随之迭代。
