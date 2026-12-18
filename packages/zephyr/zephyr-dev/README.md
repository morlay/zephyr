# @morlay/zephyr-dev

**开发运行时与构建器**：在 `@morlay/zephyr-app` 的运行时之上，加前端动态构建 / HMR、后端换树，以及最终产物的构建流程。

## 安装

```sh
pnpm add -D @morlay/zephyr-dev
```

## 快速上手

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { devProviders, startDev } from "@morlay/zephyr-dev/node";

// 装配面：dev 行叠在应用清单之前，只有一棵树
const providers = [...devProviders({ hmr: { client: true, server: true } }), ...appProviders(mode)];
const app = await bootstrapApplication({ providers });

// 起会话：交进已装配的树，回 { port, url, close() }；close() 幂等
const session = await startDev({ app });
```

`startDev` 只接已装配的树：装配根、页面根、vite 缓存、数据根与当文件名单都从树里的 `AppEnv` / `Federation` 读，它报真实端口、幂等收尾；命令行给的 `--port` / `--host`（可选）只用来提示宿主顺延，监听地址与端口已由启动器下发给树。

## 配置

1. **`mode.packaged`** _boolean_：打包形态，清空 `dev.include`（全部预编译），预打包产物与页面模块按 production 编译（`process.env.NODE_ENV=production`，React 用 production 构建）；缺省非打包，`@morlay/*` 当文件走 vite，保持 development。
2. **`mode.hmr.client`** _boolean_：客户端 HMR（vite 热更），缺省开。
3. **`mode.hmr.server`** _boolean_：服务端 HMR（等空闲后换树），缺省开。

CLI 的 `dev.hmr` 配置与环境变量合成后交给 `devProviders()`。

## 对外入口

1. **`@morlay/zephyr-dev`**：不需要装配的那一半：`compile` / `bundlePackage` / `prebundleAll` / `planPrebundle`、路由空间常量、解析规则。
2. **`@morlay/zephyr-dev/node`**：装配行与启动面：`devProviders()` / `startDev()` / `provideClientModules()` / `provideServerHmr()` / `provideHttp()`。
3. **`@morlay/zephyr-dev/build`**：`zephyrClientViteConfig()`，静态面构建用的 vite 配置片段。
4. **`@morlay/zephyr-dev/testing`**：主出口与 `./node` 的合集，给用例。
5. **`@morlay/zephyr-dev/federation/prebundle`** 与 **`-plan`**：构建期前端预编译的实现，通常直接用 `compile()`。

## 兼容性与要求

1. 带 `vite` / `rolldown` / `lightningcss` / `chokidar`：只在开发与构建期用，运行时不依赖它。
2. 方向是 `zephyr-cli → zephyr-dev → zephyr-app → zephyr`，单向。

## 深入

- 请求链、旁路白名单与产物目录：[开发构建与产物布局](../.agents/designs/20261113-开发构建与产物布局.md)

维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
