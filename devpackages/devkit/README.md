# @local/devkit

构建期与审计工具：`devkit build` 管 cordis 插件包的打包与发布态清单，`devkit audit` 管结构性检查，
另带发布线与清理子命令。只在构建期与 CI 跑，不进发布物。

## 安装

仓库内的 workspace 包（`private: true`），不安装、不发布：用 `pnpm exec devkit <命令>`。

## 快速上手

```sh
just build    # = devkit build：从包的 exports 推导入口，打包并写回清单
just audit    # = devkit audit：逐包检查 + 根上汇总，有违规退出 1
```

## 配置

入口约定：包的 `exports` 就是构建计划，写什么打什么。

1. `.` 对应 `src/index.ts`；`./x` 对应 `src/x.ts` 或 `src/x/index.ts`。
2. `./dsh-bundle` 只进发布态清单（源 `src/dsh-bundle.ts`，产物 `dist/cordis.patch.yml`）。
3. `./client` 走 client 打包，不在 host 构建里。

构建出的 `dist/<入口>.d.mts` 来自全仓声明树（构建内确保一次），`exports` 以现有清单为底按入口更新；
`publishConfig.exports` 与 `engines.dsh` 只对 `private: false` 的包写。

## 命令

- `devkit build [--filter <包>]`：逐包构建并写回清单。
- `devkit audit [--write] [--assembly]`：全部检查；`--write` 顺带删未用依赖，`--assembly` 出上游装配差集报告（信息，不进退出码）。
- `devkit publish [--github] [--dry-run] [--force-republish] [--registry <url>]`：发布；`--github` 只在 CI 里跑。
- `devkit verify-release [--filter <包>] [--keep]`：发布前验收。
- `devkit version <版本> [--dry-run]`：只 bump 发布集合。
- `devkit clean`：删 `target/dts` 与各包 `dist`。

根 `justfile` 的 `build` / `audit` / `publish` / `publish-npm` / `verify-release` / `version` / `dts` 都是它们的薄包装。

## 出口

- **`.`** _包根_：门面，转出构建面与审计面的类型与函数（`src/index.ts` 只做 re-export）。
- **`./build`**：`buildPackage` / `planOf` / `writeBuildManifest` / `writePackageManifest`。
- **`./audit`**：检查规则与汇总器。

## 兼容性与要求

1. 只在构建期用：产品包在 `scripts` 里按命令调它，不在 `dependencies` 里依赖它。
2. 产物与清单写回都是生成物，手改会被下一次 `just build` 覆盖。
3. 版本：仓库根 `pnpm` 与 Node 由 `mise` 锁定（[版本与工具链](../../mise.toml)）。

## 链接

- 维护者看[工具链层规则](../AGENTS.md)；规则口径、构建与发布线在[本包记录树](./.agents/)。
- 许可：[MIT](../../LICENSE)。
