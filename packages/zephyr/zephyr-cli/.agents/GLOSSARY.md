# zephyr-cli（启动器与命令树）

框架层的启动器：命令内核与四阶段、命令树、工作区配置解析、布局与数据根；装配层写本部署那一份配置内容与部署值（消费），行内只经 `AppEnv` 读、不拼路径。
上下文边界见仓库根 [定义权地图](../../../../.agents/GLOSSARY-MAP.md)。

## 术语

### 部署值与解析

**运行模式（mode）**：
一次运行的形态与部署参数，由 CLI 提供一行的只读值（令牌 `CliMode`）：`command` / `workspace` / `profileDir` / `dataDir` / `defaultWorkingDirectory` / `dataDirSpec` / `configFile` / `port` / `host` / `packaged`。
形态由命令路径决定（`dev` / `build` / `preview` / `desktop`），不由枚举决定；装配面 `inject(CliMode)` 读它，不读环境变量。见[命令内核与四阶段](./designs/20261110-命令内核与四阶段.md)。
_避免使用_：profile（上游概念）、运行环境

**工作区配置**：
工作区根的 `zephyr.config.ts`——本仓库唯一的配置面（`server` / `client` / `dev.hmr` / `desktop` / `dataDir` / `plugins`）：它描述这个工作区是什么，不描述有哪些命令（核心三命令永远存在）。
`package.json` 里的同名字段不参与配置。见[命令内核与四阶段](./designs/20261110-命令内核与四阶段.md)。
_避免使用_：应用配置、项目配置

**装配根（`profileDir`）**：
`package.json` 所在的目录：源码形态是工作区，打包形态是产物根（`dev` 取工作区，`build` / `preview` 取闭包目录）。
依赖解析、`profileManifest` 与闭包入口都按它定位；起始目录 `defaultWorkingDirectory` 是另一件事，不混用。见[目录契约](../../zephyr-app/.agents/designs/20261114-目录契约.md)。
_避免使用_：项目根、profile 目录

**数据根**：
`dataDir`：只放宿主侧、我们自己的格式（sessions / settings / credentials / storages 与缓存），缺省 `<profileDir>/.dsh-store`；三种写法由 CLI 解析：`workspace` / `xdg` / 绝对路径。
缓存根是 `<dataDir>/cache`，用途目录一律走 `cacheDirOf(namespace)`。见[目录契约](../../zephyr-app/.agents/designs/20261114-目录契约.md)。
_避免使用_：数据目录、存储根
