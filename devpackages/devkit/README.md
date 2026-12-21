# @local/devkit

构建期与审计工具：`devkit build` 管 cordis 插件包的打包与发布态清单，`devkit audit` 管结构性检查，
`devkit docs` 生成定义权地图，另带发布线与清理子命令。只在构建期与 CI 跑，不进发布物。

## 安装

仓库内的 workspace 包（`private: true`），不安装、不发布：用 `pnpm exec devkit <命令>`。

## 快速上手

```sh
just build    # = devkit build：从包的 exports 推导入口，打包并写回清单
just audit    # = devkit audit：逐包检查 + 根上汇总，有违规退出 1
just docs     # = devkit docs：从各 .agents/GLOSSARY.md 生成 .agents/GLOSSARY-MAP.md
```

## 配置

入口约定：包的 `exports` 就是构建计划——值写 `./src/…` 的模块源码入口就打包，写什么打什么。

1. 普通包从 `exports` 读入口（`.` 是包根，其余按子路径）；非模块源码的出口（样式、资产）随 `src` 发，不打包。
2. bundle 包（dsh 行入口）按固定文件认：`src/dsh-bundle.ts` 是包根入口，`src/dsh-bundle.client.ts` 是浏览器半；顶层 `exports` 是空对象，发布态出口写 `.`、`./package.json`、`./cordis.patch.yml` 与有浏览器半时的 `./client`。
3. `bin` 的 `./src/…` 目标建隐藏入口：产物落位、不进顶层 `exports`。

写回：顶层 `exports` 以现有清单为底按入口更新（保留手写面）；`publishConfig.exports`、`engines.dsh`、`repository` 与 bundle 的 `dsh.bundle.patch` 只对 `private: false` 的包写；`./client` 与 `./cordis.patch.yml` 只进发布态清单。

## 命令

- `devkit build [--filter <包>]`：逐包构建并写回清单。
- `devkit audit [--write] [--assembly]`：全部检查；`--write` 顺带删未用依赖，`--assembly` 出上游装配差集报告（信息，不进退出码）。
- `devkit docs [--check]`：生成定义权地图（由各 `.agents/GLOSSARY.md` 生成；`--check` 只校验，不一致退出 1）。
- `devkit publish [--github] [--dry-run] [--force-republish] [--registry <url>]`：发布；`--github` 只在 CI 里跑。
- `devkit verify-release [--filter <包>] [--registry <url>] [--keep]`：发布前验收。
- `devkit version <版本> [--dry-run]`：只 bump 发布集合。
- `devkit clean`：删 `target/dts` 与 `packages/*/*`、`devpackages/*` 的 `dist`。

根 `justfile` 的 `build` / `audit` / `docs` / `publish` / `publish-npm` / `verify-release` / `version` / `clean-dist` 都是它们的薄包装（`just dts` 是 `dts-prepare` 的入口）。

## 出口

- **`.`** _包根_：门面，转出构建面与审计面的类型与函数（`src/index.ts` 只做 re-export）。
- **`./build`**：`buildPackage` / `planOf` / `writeBuildManifest` / `writePackageManifest`。
- **`./audit`**：检查规则（`rules.ts`）与文档判据（`docs-links.ts`）。

## 兼容性与要求

1. 只在构建期用：产品包在 `scripts` 里按命令调它，不在 `dependencies` 里依赖它。
2. 产物与清单写回都是生成物，手改会被下一次 `just build` 覆盖。
3. 版本：仓库根 `pnpm` 与 Node 由 `mise` 锁定（[版本与工具链](../../mise.toml)）。

## 链接

- 维护者看[工具链层规则](../AGENTS.md)；规则口径、构建与发布线在[本包记录树](./.agents/)。
- 许可：[MIT](../../LICENSE)。
