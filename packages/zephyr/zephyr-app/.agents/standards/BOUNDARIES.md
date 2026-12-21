# zephyr-app：边界与判据

本包是**运行时**（宿主与浏览器双态）：只出契约、`XxxDefault` 与域装配函数（`provideXxx`）；运行期语义归 cordis。

## 边界

1. **开发态的一切不在本包**：vite、联邦预编译、页面兜底（`/@fs` 与 HMR 注入）、node 侧补强住 `zephyr-dev` 与 `dsh-oxc-node`；本包只有三条空契约（`ClientAssets` / `DevHmr` / `IdleGuard`）。判据：`src/__tests__/dev-deps-absent.spec.ts`。
2. **路径只从 `AppEnv` 来**：`dataDir` / `profileDir` / `defaultWorkingDirectory` / `profileManifest` / `cacheDirOf()`；不读环境变量、不向上找目录，`process.cwd()` 只在 `AppEnvDefault` 的构造里出现一次。见[目录契约](../designs/20261114-目录契约.md)。
3. **装配单位是域函数**：每个域一个 `provideXxx(...features)`，装配面只写 `providers: [...provideXxx()]`；没有 `imports`、没有 Module 容器。
4. **绑定只在契约上声明**：`@RemoteGroup` / `@RemoteMethod` 写在 `src/endpoint/` 的契约上，别处不声明绑定。判据：`just audit` 的「绑定只在 `src/endpoint/` 的契约上声明」。
5. **client 链顺序是硬要求**：`ConfigForms`（`SettingsHost` 或 `ConfigFormsInMemory`）要排在 `provideClientChain()` 之前——后者带上 `@morlay/zephyr-ui` 的 `provideUi()`（全量 UI 机制），机制行在依赖表里要 `configForms`，缺它装配期预检就报「没有提供者」。几个上游行在 `apply` 期同步读别人的服务。见[上游行的依赖面与装配顺序](../../../.agents/designs/20261123-上游行的依赖面与装配顺序.md)。
6. **测试的存储替身每次新建**：`installStorageShim()` 接管 `localStorage`，装配夹具用 `onTestFinished(installMemoryStorage())` 每次新建独立内存表并还原原属性；不 `localStorage.clear()`，对照也不靠「同一页面跑两次装配」（第二次链路不干净，会假绿）。见[债：右栏布局持久化不区分窗口与装配](../debts/20261126-右栏布局持久化不区分窗口与装配.md)。

## 上游包白名单

1. **两类之内**：本包源码里的 `@deepseek-ai/*` 只容基础设施与 UI 原语两类，表外的包即业务泄漏，按「边界」一节的归属搬回所属的域。
2. **基础设施**（`@deepseek-ai/` 下）：`cordis` / `schemastery` / `dsh-api-gateway` / `dsh-api-remotes` / `dsh-api-remote-access` / `dsh-client-connection` / `dsh-client-resources` / `dsh-client-store` / `dsh-client-web` / `dsh-credentials` / `dsh-home-paths` / `dsh-host-webserver` / `dsh-scope` / `dsh-settings` / `dsh-typert-protocol` / `dsh-typert-registry` / `dsh-util-crypto`。
3. **UI 原语**（`@deepseek-ai/` 下）：`dsh-client-ui-slots` / `dsh-client-ui-theme` / `dsh-client-ui-settings`。
4. **范围**：`packages/zephyr/zephyr-app/src/**` 的 `import` / `export … from` / `import()` 说明符与源码里的字符串字面量；`__tests__` 与 `src/testing` 都算，注释里的名字不算。

## 判据

1. 本包用例：`pnpm exec vitest run packages/zephyr/zephyr-app`（从仓库根）。
2. 上游包白名单：`just audit` 的「zephyr-app 上游包白名单」。
3. 出口与依赖面：`just audit` + `just lint`；产物面 `just build`。
