# 宿主装配面（`@morlay/zephyr-app` 的入口形状与行边界）

状态：已实现——本包是运行时（宿主半 + 浏览器半），入口只出契约、`provideXxx` 与生产态的行；开发态整体住 [`@morlay/zephyr-dev`](../../../zephyr-dev/README.md)。
范围：`packages/zephyr/zephyr-app/` 的宿主半（`src/*.service.ts` 与它们的 `provideXxx`，契约在 `src/contract/`）与出口形状（`.` / `./contract` / `./endpoint` / `./testing` / `./ui`）。
非目标：联邦产物的构建规则（[客户端资源的联邦式预编译](./20261013-客户端资源的联邦式预编译.md)）、`/api` 前缀与 wire 载体（[connection 的 /api 前缀](./20261109-connection的api前缀.md)）、命令与四阶段（`zephyr-cli`）、开发运行时与产物形状（[开发构建与产物布局](../../../.agents/designs/20261113-开发构建与产物布局.md)）、浏览器半的渲染。
关联：[开发构建与产物布局](../../../.agents/designs/20261113-开发构建与产物布局.md)、[ADR 不 fork 上游前端组件只做插槽扩展](../../../../agent-ex/.agents/adrs/20261001-不fork上游前端组件只做插槽扩展.md)。

## 一、决定

1. **入口形状**：主出口只出契约 + `provideXxx` + 生产态行；服务实现（`*Default`）不进包根，测试走 `./testing`；浏览器半走 `./ui`——宿主进程加载包入口时不能带进 CSS / React。
2. **依赖方向**：`zephyr-cli → zephyr-dev → zephyr-app → zephyr`，单向；本包不声明对 `zephyr-dev` 的依赖——`pnpm -r` 的任务图成环就整体拒跑，假红最容易被读成工具坏了。
3. **部署参数**：`AppEnv` 是唯一来源；`process.cwd()` 只在 `AppEnvDefault` 构造里出现一次——部署值只有装配面知道。
4. **路由**：`WebServer` 只记形状（`register` 的 prefix / exact、`registerUpgrade`、`registerFallback`、`routesOf()`），语义归注册方——路由表是「谁接管了哪个前缀」的唯一事实。
5. **开发态三缝**：三条空契约把 dev 的实现挡在包外（`ClientAssets`、`DevHmr`、`IdleGuard`）——运行时不需要构建器。
6. **remote 装载**：清单由提供者登记（`@RemoteGroup` 经 `remoteDescriptorsOf` 编译成 descriptor），本包只给登记与挂载机制——谁能解析那个说明符，谁提供 import。
7. **生产态**：`productionProviders()` 只装静态投递与页面兜底（`StaticClientAssets` + `ServeStatic`），认的地址空间只有 `CLIENT_MODULES_PREFIX`——产物里不该有构建器。

## 二、现状事实

1. 入口：`src/index.ts`（契约 + `provideXxx` + `productionProviders` + `MuxServer`）、`src/ui/index.ts`（浏览器半）。`package.json` 的 `exports` 是 `.` / `./contract` / `./endpoint` / `./testing` / `./ui` / `./ui/app-boot` / `./ui/boot-page` / `./ui/base.css`。
2. `AppEnv`：契约 `src/contract/_internal/app-env.ts`，实现 `AppEnvDefault`（cwd 只读一次，`cacheDir = <dataDir>/cache`）。
3. `WebServer`：`src/contract/_internal/web-server.ts`（令牌名 `webServer`，与上游同名）。`register` 的 `kind: "prefix" | "exact"`，fallback 单独一条（`routesOf()` 里记成 `kind: "fallback"`）；对未注册路径实现直接 destroy socket，所以 HMR 那条即使 handler 为空也必须注册。
4. `Connection`：`src/connection.service.ts`（`/api` 前缀 + 信任围栏）；浏览器半 `src/ui/connection.service.ts` 自己实现（同源 HTTP + WebSocket）。
5. wire 面：`src/api-gateway.service.ts` / `src/api-gateway.provide.ts`（`ApiGatewayDefault` 是 `typertGateway` 的实现）、`src/mux-server.service.ts`、`src/remote-handlers.service.ts`、`src/remote-groups.host.ts` 与 `src/ui/remote-groups.client.ts` + `src/ui/remote.service.ts`；组清单由 `provideRemoteGroups()` 与 `provideClientRemoteGroups()` 统一读并 `$mount`，业务域不自己挂。
6. 开发态住在 `zephyr-dev`：`client-modules.service.ts`（`install()` 注册 prefix → `Federation.serve`、fallback → `WebServe`、HMR 的空 upgrade 三条路由，收尾打印 `routesOf()`，再按登记的 descriptor 调 `mountRemotes`）、`http/serve.service.ts`、`internal/server-hmr.ts`、`devProviders()` / `startDev()`。
7. 生产态：`src/production.provide.ts` 的 `productionProviders({ clientModulesDir })` → `StaticClientAssets` + `ServeStatic`；`AppEnv` 不在这里装（由应用的清单装，两处都装会撞 `service "app-env" has been registered`）。

## 三、模块边界与接口

```mermaid
flowchart LR
  CLI[zephyr-cli] --> DEV[zephyr-dev：dev 实现与联邦路由]
  DEV --> APP[zephyr-app：契约 + provideXxx + 生产态行]
  APP --> Z[zephyr：装配内核与令牌表]
  APP -.->|不 import| DEV
```

1. **`AppEnv`**（`src/app-env.service.ts` + 契约）拥有部署参数与派生路径的唯一来源（含缓存命名空间规则）；不拥有端口与数据目录的取值策略（CLI 的 `CliMode` 给）。
2. **`WebServer`**（`src/web-server.service.ts` + 契约）拥有 http 宿主的启停、路由注册与快照；不拥有各前缀的语义。
3. **`Connection`**（`src/connection.service.ts`）拥有 `/api` 前缀、信任围栏、准入放行、`createSharedFetchHandler` 的转交；不拥有认证实现、帧协议与 rpc 分派。
4. **wire**（`src/{api-gateway,mux-server,remote-handlers,wire-dispatch,remote-groups.host,typert}.service.ts`）拥有方法路由表、gateway 面、事件源、remote 装载机制；不拥有具体业务组。
5. **三条空契约**（`src/contract/_internal/{client-assets,dev-hmr,idle-guard}.ts`）只声明缝：资产怎么出、何时可换树、谁忙；不拥有任何开发态实现。
6. **生产态**（`src/production.provide.ts`）拥有静态目录投递 + 页面兜底的两行；不拥有构建。
7. 接口：`provideWeb()` / `provideConnection()` / `provideApiGateway()` / `provideMuxServer()` / `provideTypert()` / `provideAppEnv()` 各返回 provider 清单；`WebServer.register` / `registerUpgrade` / `registerFallback` 各返回撤销函数；`RemoteHandlersDefault` 的 `register` / `registerStream` 返回撤销函数。
8. 不变量：撤销顺序与注册顺序相反；页面只由 fallback 接管；本包不 import `@morlay/zephyr-dev`（判据 `dev-deps-absent.spec.ts`）。
9. 深度：删掉这一层，每个装配面都要自己决定「入口要不要带进 CSS / React」「部署值从哪来」「谁接管哪个前缀」「remote 什么时候挂」——错一处就是白屏或 404，且都发生在启动期而不是编译期。

## 四、行为与边界

1. 正常：装配面把 `provideXxx()` 拼成清单 → `bootstrapApplication` 按 `inject` 声明排序、逐行回填 → 各行的 `onInit` 注册路由 / 挂 remote。
2. 错误：`AppEnv` 缺值不兜底 cwd 之外的东西；`WebServer` 对未注册路径 destroy socket（缺一条 HMR upgrade 的症状是 socket 直接断）。
3. 生命周期：`onDispose` 逆序撤销自己注册的东西（路由、字典、remote 的 `$mount` 结果）。
4. 形态：`AppEnv` 与路由的形状在 dev / prod 一样，差别只有「谁实现 `ClientAssets`」（dev 的 vite + 联邦 vs prod 的静态目录）。

## 五、验收判据

1. 路由注册即记录（prefix / fallback / upgrade 都出现在 `routesOf()`）：`src/__tests__/webserver.spec.ts`。
2. `AppEnv` 的派生路径跟着覆盖走、`cacheDirOf` 只拼一段命名空间：`src/__tests__/app-env-config.spec.ts`、`src/__tests__/cache-namespaces.spec.ts`。
3. 生产态只投递静态目录（不认 `/@fs`、不认 vite）：`src/__tests__/static-client-assets.spec.ts`。
4. 本包不依赖开发运行时（`dependencies` 里没有 vite / chokidar / lightningcss）：`src/__tests__/dev-deps-absent.spec.ts`。
5. 一份 descriptor 两边都能挂（上游 `$mount` 与我们的 `Remote` 同形）：`src/__tests__/remote-descriptor-portability.spec.ts`。
6. 只装 bundle 自身也能起来（不依赖宿主补件）：`packages/dsh-bundle/*/src/__tests__/self-sufficiency.spec.ts`（`mountBundleAlone`，`./testing`）。

```sh
pnpm exec vitest run packages/zephyr/zephyr-app
```

## 六、取舍

1. 做 Module 容器 / `imports`——否掉：装配只有 provider 清单，依赖只有 `inject`。
2. 从包门面导出服务实现——否掉：`XxxDefault` 是装配内部的东西，测试走 `./testing`。
3. 让 `WebServer` 认识前缀语义——否掉：注册面只记形状，语义归注册方。
4. 在 `AppEnv` 里读环境变量——否掉：部署值由 CLI 的 `CliMode` 给。
5. 把开发态实现留一个「也在本包但可选」的分支——否掉：那是同一个入口的第二种形态，靠三条空契约挡住更便宜。

## 七、不做与已知债

1. 不实现 `/api` 的 wire 语义（归上游 `api-gateway` 与 `ConnectionDefault`）。
2. 不做浏览器半的渲染与槽位（归渲染器与各 client 行）。
3. `Remote.upstream` 声明了但生产实现给空对象（只有 `./testing` 的 `LocalRemote` 兑现它）：见[扩展必须能在两套装配里跑](./20261126-扩展必须能在两套装配里跑.md)的「未收口的契约成员」。
