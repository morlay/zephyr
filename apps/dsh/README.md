# dsh web（容器）

用发布线上的 `@deepseek-ai/dsh` 起 Web UI，并装上四个 `@morlay/*` bundle
（`dsh-agent-use-profile` / `better-session` / `dsh-configurable-sandbox-profile` / `dsh-session-mode-profile`）。
验的是「发布出去的东西能不能装成产品」，不是 workspace 源码。

## 安装

1. Docker 与 compose v2。
2. 一个装得到 `@morlay/*` 的 registry：本地起 verdaccio（同时代理 npmjs）
   `docker compose -f tool/npr/compose.yml up -d`。

## 快速上手

```sh
just dsh up      # 构建 + 后台起（构建由 compose 负责，别手动 docker build）
just dsh logs    # 跟日志
```

浏览器开 `http://localhost:3000`（端口由 `DSH_WEB_PORT` 改）。

## 配置

进程环境给，compose 透传进镜像：

- **`DEEPSEEK_HARNESS_VERSION`** _string_：上游 `@deepseek-ai/dsh` 的版本。
- **`ZEPHYR_VERSION`** _string_：四个 `@morlay/*` bundle 的版本，镜像按它装包。
- **`NPM_REGISTRY`** _string_：装包用的 registry；缺省指向宿主机的本地 registry。
- **`DSH_WEB_PORT`** _number_：Web UI 端口；缺省 3000。
- **`DSH_WEB_HOST`** _string_：监听地址；容器入口读它，缺省取容器自己的 IP（上游拒绝 wildcard）。compose 透传宿主侧的 `DSH_WEB_HOST`（不设时为空串，仍回落容器 IP）。
- **`DEEPSEEK_API_KEY`** _string_：模型凭据。

数据只有会话库挂到宿主机 `apps/dsh/target/.dsh/sessions`（容器里的 `/dsh/sessions`），profile 与 pnpm store 都在镜像里。
那份 `sessions.sqlite` 是用户的会话，重建不出来：动手前先 `ls -la apps/dsh/target/.dsh`，看见 `*.sqlite` 就别整目录删。

## 命令

- `just dsh up`：`--no-cache` 构建后后台起（先清旧容器）。
- `just dsh debug`：同上，前台跑，直接看启动日志。
- `just dsh build`：只构建。
- `just dsh down`：停。
- `just dsh logs`：跟 `dsh-web` 的日志。

容器里另有上游 CLI：`docker exec dsh-dsh-web-1 node /app/node_modules/@deepseek-ai/dsh/lib/bin.js --help`。
想加实验包就自己装，例如 timeline（任务树 / 进度条 / 定时报告，`@deepseek-ai/dsh-timeline`）：
它住在 `packages/experimental/`、无稳定性承诺，本部署默认不带。

## 兼容性与要求

1. `DEEPSEEK_HARNESS_VERSION` 要落在四个 bundle 的 `engines.dsh` 之内
   （`node -p "require('./packages/agent-ex/session-rdb/package.json').engines.dsh"`）：落后一版 `dsh plugin add` 直接拒绝安装。
2. 容器里不装 TS 加载器：发布包对上游 `./src/*` 子路径的引用已在构建期内联。
3. 换了 `ZEPHYR_VERSION` 就重跑 `just dsh up`：镜像按版本重装那四个包；同版本重发要看包内容而不是版本号。

## 链接

- 维护者看[装配层规则](../AGENTS.md)；发布纪律见[仓库根规则](../../AGENTS.md)。
- 许可：[MIT](../../LICENSE)。
