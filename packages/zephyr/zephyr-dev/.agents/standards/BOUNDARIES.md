# zephyr-dev：边界与判据

开发运行时与构建器：在 `zephyr-app` 的运行时之上加前端动态构建 / HMR、后端换树，以及产物的构建流程。

## 边界

1. **依赖单向**：`zephyr-cli → zephyr-dev → zephyr-app → zephyr`，反向 import 即错（否则 `pnpm -r` 的任务图成环）。
2. **运行时不依赖它**：`client_modules/` 与 `node_modules/` 闭包都查不到本包；判据 `zephyr-app/src/__tests__/dev-deps-absent.spec.ts`。
3. **装配行单独一个出口**：`./node` 的 `devProviders` / `startDev` 注入宿主运行时（`AppEnv` / `WebServer` / `Federation` / `ClientAssets`），从主出口出来会把 vite 的模块图带进每个只要 `bundlePackage` 的地方。
4. **`devProviders(mode)` 只有两个开关**：`packaged`（打包形态清空 `dev.include`）与 `hmr.{client,server}`；别再加第三个。
5. **`startDev()` 接收已装配的树**：部署事实（装配根、页面根、vite 缓存、数据根、当文件名单）都从树里的 `AppEnv` / `Federation` 读，调用方不再交第二份；它报真实端口、幂等收尾，不自己 bootstrap 一棵只含 dev 行的树（`zephyr dev` 只有一棵树）。见[开发构建与产物布局](../../../.agents/designs/20261113-开发构建与产物布局.md)。

## 判据

1. 本包用例：`pnpm exec vitest run packages/zephyr/zephyr-dev`（从仓库根）。
2. 出口与依赖面：`just audit` + `just lint`。
