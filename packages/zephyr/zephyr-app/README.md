# @morlay/zephyr-app

**运行时**（宿主与浏览器双态）：web server 与路由表、connection、remote、api-gateway、`AppEnv` 部署参数、client 行清单，以及浏览器半的官方 client 链。
每个域导出一个装配函数（`provideXxx`），应用只在清单里叠这些函数。

## 安装

```sh
pnpm add @morlay/zephyr-app @morlay/zephyr @deepseek-ai/cordis react react-dom
```

## 快速上手

```ts
// 宿主（node）
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { AppEnvDefault, configureWebStartup, provideAppEnv, provideWeb } from "@morlay/zephyr-app";

const app = await bootstrapApplication({
  providers: [
    ...provideAppEnv(configure(AppEnvDefault, { profileDir: process.cwd() })),
    ...provideWeb(configureWebStartup({ port: 3000 })),
  ],
});

// 浏览器：ConfigFormsInMemory 是测试替身，真实应用换成 Host 那份
import * as ui from "@morlay/zephyr-app/ui";

await ui.bootstrapClient({
  providers: [ui.ConfigFormsInMemory, ...ui.provideClientChain()], // 再叠 ui.provideTheme()、ui.provideLayout()
});
```

## 配置

1. **`AppEnv.values.profileDir`** _string_：装配根（`package.json` 所在目录），缺省 `process.cwd()`。
2. **`AppEnv.values.dataDir`** _string_：数据根，缺省 `<profileDir>/.dsh-store`。
3. **`AppEnv.values.defaultWorkingDirectory`** _string_：新会话的起始目录，缺省同 `profileDir`。
4. **`AppEnv.cacheDir` / `AppEnv.profileManifest`** _string_：运行缓存根 `<dataDir>/cache`（用途目录走 `cacheDirOf(namespace)`）与 `<profileDir>/package.json`。
5. **`provideWeb(configureWebStartup({ port, host }))`**：监听地址与端口由装配面给。

浏览器半的装配顺序是硬要求：`ConfigForms`（`SettingsHost` 或 `ConfigFormsInMemory`）→ `provideClientChain()` → `provideTheme()` → `provideLayout()`。

## 对外入口

1. **`.`**：宿主装配（`provideAppEnv` / `provideWeb` / `provideApiGateway` / `provideConnection` / `provideRemoteAccess` / `provideTypert` …）、`AppEnv` 与 `AppEnvDefault`、宿主侧契约。
2. **`./contract`**：契约面与投影契约（`AppEnv`、`Credentials`、`ClientAssets`、`DevHmr`、`IdleGuard`、`Slots` 等）。
3. **`./endpoint`**：`@RemoteGroup` / `@RemoteMethod` 端点声明。
4. **`./ui`**：浏览器装配（`bootstrapClient` / `provideClientChain` / `provideTheme` / `provideLayout` / `provideLocale` / `provideSidebarRight` / `ConfigFormsInMemory`）与插槽渲染面。
5. **`./testing`**：装整套应用的夹具与进程内 transport。

## 兼容性与要求

1. `react` / `react-dom` 与 `@deepseek-ai/cordis` 是 peer；宿主版本按 `engines.dsh` 判定。

## 深入

- 归属与上游白名单：[层能力清单](./.agents/designs/20261124-层能力清单.md)

维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
