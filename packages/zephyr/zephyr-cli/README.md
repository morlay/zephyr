# @morlay/zephyr-cli

把 zephyr 工作区跑成（或打成）应用：`dev` 起开发形态，`build` 产出可分发应用，`preview` 跑产物。

## 安装

```sh
pnpm add -D @morlay/zephyr-cli
```

## 命令

1. **`zephyr dev [工作区]`**：装配应用清单（含 vite HMR），服务端源码变了就整棵换树。
2. **`zephyr build [工作区]`**：产出一份可分发应用到 `server.outputDir`（缺省 `target/<应用名>/`）：`client_modules/` + `node_modules/` + `src/server.ts` + `bootstrap.mjs` + `package.json`。
3. **`zephyr preview [工作区]`**：只吃已有产物，缺 `bootstrap.mjs` / `client_modules/` 就报错。

全局选项：`--config <路径>`、`--data-dir <workspace|xdg|绝对路径>`、`--port <n>`、`--host <h>`、`--log-level <debug|info|warn|error|silent>`；`--port` / `--host` 缺省读 `PORT` / `HOST`。

## 配置

工作区根的 `zephyr.config.ts`（裸对象，不用 `defineConfig`）——它描述这个工作区是什么，不描述有哪些命令。

```ts
import { provideDesktopBundle } from "@morlay/zephyr-desktop-bundle";
import type { ZephyrConfig } from "@morlay/zephyr-cli";

export default {
  server: { entry: "./src/server.ts" },
  client: { entry: "./src/client/index.html" },
  dev: { hmr: { server: false } },
  plugins: [...provideDesktopBundle({ id: "ai.deepseek.zephyr.custom", name: "Zephyr Custom" })],
} satisfies ZephyrConfig;
```

1. **`server`** _必填_：`entry` 是服务端入口（文件默认导出 provider 清单），`outputDir` 是产物根（缺省 `target/<应用名>/`）。
2. **`client`** _必填_：`entry` 是页面 `index.html`；`vite` 是内联的 vite 配置片段（用 `@morlay/zephyr-dev/build` 的 `zephyrClientViteConfig({ repoRoot })`，不需要 `vite.config.ts`）；`plugins` 加额外 vite 插件。
3. **`dev.hmr`** _可选_：`client` / `server` 两半，缺省都开；`ZEPHYR_HMR_CLIENT` / `ZEPHYR_HMR_SERVER` 覆盖（`0|false|off|no` 关，`1|true|on|yes` 开）。
4. **`dataDir`** _可选_：`workspace`（缺省）/ `xdg` / 绝对路径。
5. **`desktop`** _可选_：`id` / `name` / `icon` / `window`，只有装了桌面插件才用到。
6. **`plugins`** _可选_：追加到命令树的装配行。

## 对外入口

1. **`zephyr`**：CLI 命令（bin）。
2. **`.`**：`ZephyrConfig`、解析后的 `ResolvedConfig`、`Workspace` 令牌等 CLI 侧 API。
3. **`./testing`**：测试入口。

## 兼容性与要求

1. `node >= 24.11.0`；`vite` 是 peer。
2. 桌面命令不在这里：它们由 `@morlay/zephyr-desktop-bundle` 经配置的 `plugins` 追加。

## 深入

- 形状与四阶段：[命令内核与四阶段](./.agents/designs/20261110-命令内核与四阶段.md)

维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
