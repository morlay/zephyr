# @morlay/zephyr-app

**运行时**（宿主与浏览器双态）：web server 与路由表、connection、remote、api-gateway、`AppEnv` 部署参数、client 行清单，以及浏览器半的官方 client 链。
每个域导出一个装配函数（`provideXxx`），应用只在清单里叠这些函数。

## 安装

```sh
pnpm add @morlay/zephyr-app @morlay/zephyr-ui @morlay/zephyr @deepseek-ai/cordis react react-dom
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

// 浏览器半：`ConfigForms` 要排在 `provideClientChain()` 之前（UI 机制在 `@morlay/zephyr-ui` 的 `provideUi()` 里，由 client 链带上），完整例子见装配清单所在的应用
```

## 配置

1. **`AppEnv.values.profileDir`** _string_：装配根（`package.json` 所在目录），缺省 `process.cwd()`。
2. **`AppEnv.values.dataDir`** _string_：数据根，缺省 `<profileDir>/.dsh-store`。
3. **`AppEnv.values.defaultWorkingDirectory`** _string_：新会话的起始目录，缺省同 `profileDir`。
4. **`AppEnv.cacheDir` / `AppEnv.profileManifest`** _string_：运行缓存根 `<dataDir>/cache`（用途目录走 `cacheDirOf(namespace)`）与 `<profileDir>/package.json`。
5. **`provideWeb(configureWebStartup({ port, host }))`**：监听地址与端口由装配面给。

浏览器半的装配顺序是硬要求：`ConfigForms`（`SettingsHost` 或 `ConfigFormsInMemory`）要排在 `provideClientChain()` 之前——后者带上 `@morlay/zephyr-ui` 的 `provideUi()`（全量 UI 机制），UI 消费者都排在它之后。

## 对外入口

1. **`.`**：宿主装配（`provideAppEnv` / `provideWeb` / `provideApiGateway` / `provideConnection` / `provideRemoteAccess` / `provideTypert` …）、`AppEnv` 与 `AppEnvDefault`、宿主侧契约。
2. **`./contract`**：client 能力的契约面与投影契约（`AppEnv`、`Credentials`、`Connection`、`RemoteClient`、`ResourcesClient`、`ClientAssets`、`DevHmr`、`IdleGuard` 等）；UI 令牌契约在 `@morlay/zephyr-ui/contract`。
3. **`./api`**：api-group 的公共出口（`@ApiGroup` / `@ApiRoute` 声明层、元数据类型、`openApiDocumentOf` 与 `apiClient` 也从这里转出）；`./api/client` 是浏览器纯函数 `apiClient`，`./api/openapi` 是 `openApiDocumentOf`。
4. **`./endpoint`**：`@RemoteGroup` / `@RemoteMethod` 端点声明。
5. **`./ui`**：浏览器侧的 client 能力（`bootstrapClient` / `provideClientChain` / `RemoteDefault` / `RemoteGroupsClient` / `ProjectionValueStore` / `ConfigFormsInMemory` / `ConfigFormsDefault` / `installStorageShim` 等）。插槽、渲染、主题 / 布局 / 字典 / 快捷键 / 右键菜单 / 文件拖拽 / 响应式 / 右栏动作面的机制与装配函数（`provideUi`）归 `@morlay/zephyr-ui`。`./ui/app-boot` 是 dev 客户端的应用入口，`./ui/boot-page` 是启动页与失败报告（framework-free），`./ui/base.css` 是基础样式。
6. **`./testing`**：装整套应用的夹具与进程内 transport。

## 兼容性与要求

1. `react` / `react-dom` 与 `@deepseek-ai/cordis` 是 peer；宿主版本按 `engines.dsh` 判定。

## 深入

- 归属与上游白名单：[层能力清单](./.agents/designs/20261124-层能力清单.md)；维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
