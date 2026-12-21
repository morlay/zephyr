# 桌面术语表

一份桌面形态的词，只放定义。壳与插件只读，`userDataDir` 由 bundle 一处算出、显式交给壳，不进 `AppEnv`。用法与取舍见[设计 桌面功能面](./designs/20261114-desktop功能面.md)，包的门面见 [bundle 的 README](../zephyr-desktop-bundle/README.md)。

## 词

- **桌面形态**：应用以 Electron 启动、宿主行与壳在**同一个进程**里跑的运行形态（`zephyr desktop dev` 与装出来的应用），区别于 `zephyr dev` 与 `zephyr preview` 的浏览器形态。_避免使用_：桌面模式、客户端形态。
- **桌面身份**：工作区配置 `desktop` 段的值——`id`（反向域名，也是应用根目录名）、`name`、`icon`、窗口尺寸；打包后落成 `Resources/desktop.json`。字段的定义权在 `zephyr-cli` 的配置契约。_避免使用_：桌面配置、应用信息。
- **桌面插件**：`@morlay/zephyr-desktop-bundle`，往命令树追加 `desktop dev` / `desktop bundle` 并把工作区打成应用目录。_避免使用_：打包器（那是 `Packager`）。
- **壳**：`@morlay/zephyr-desktop-shell`，Electron 主进程那一侧：窗口与状态、产品菜单、单实例、导航判据、preload 桥、宿主装配与生命周期。壳不读工作区配置。_避免使用_：外壳、主进程包。
- **打包期字段**：只在打包时出现、运行期壳不读的字段（asar、`extraResources`、签名、更新源），出现在 `electronBuilderConfigOf`。_避免使用_：构建配置。
- **页面端口**：宿主 dev server 的端口（`http://127.0.0.1:<端口>`），它是**页面存储的身份**，粘在 `<userData>/page-port`；被外部进程占着时报错而不换。_避免使用_：dev 端口、随机端口。
- **窗口状态**：上次关窗时的位置、尺寸与最大化标记，存在 `<userData>/window-state.json`。配置管第一次，状态管之后。_避免使用_：窗口配置。
- **桌面用户数据**：Electron 的 `userData`——Chromium profile（页面存储、窗口状态、快捷键、GPU cache、粘住的页面端口）。它是**桌面侧部署值**，由本包一处算出后经环境变量交给壳，与宿主的数据根 `dataDir` 是两份数据。_避免使用_：数据目录。
