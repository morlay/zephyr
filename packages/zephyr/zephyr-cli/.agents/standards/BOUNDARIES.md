# zephyr-cli：边界与判据

命令是装配行，树由 CLI 摆；`dev` / `build` / `preview` 永远在清单里。形状与四阶段见[命令内核与四阶段](../designs/20261110-命令内核与四阶段.md)。

## 边界

1. **命令就是一个装配行**：`@Injectable({ multi: true })` 类 + `path` + `params` + `run`，放进配置的 `plugins` 就被 CLI 看见；父路径没有对应命令、或同一路径注册两次，都是装配错误。
2. **`params` 声明即注册**：同时供 argv 解析、`--help` 与类型用，没有第二份 schema；布尔参数自动带 `--no-`。
3. **配置只有一个面**：工作区根的 `zephyr.config.ts`（裸对象）；`server` / `client` 必填，`dev` / `dataDir` / `desktop` / `plugins` 可选。它描述工作区是什么，不描述有哪些命令。
4. **产物只由 `build` 写**：`preview` 只吃已有产物，缺 `bootstrap.mjs` / `client_modules/` 就报错，不回退重建。形状见[开发构建与产物布局](../../../.agents/designs/20261113-开发构建与产物布局.md)、[构建期前端预编译](../designs/20261114-构建期前端预编译.md)。
5. **桌面命令不在这里**：它们由 `@morlay/zephyr-desktop-bundle` 经 `plugins` 追加。

## 判据

1. 本包用例：`pnpm exec vitest run packages/zephyr/zephyr-cli`（从仓库根）。
2. 出口与依赖面：`just audit` + `just lint`；产物面 `just build`。
