mod vendor 'vendor/justfile'
# mod pg 'packages/zephyr/zephyr-rdb/tool/pg/justfile'
mod custom 'apps/zephyr-custom/justfile'
mod gallery 'apps/ui-gallery/justfile'
mod dsh 'apps/dsh/justfile'

default:
    just --list

mise *args:
    mise {{ args }}

view *args:
    pnpm view {{ args }}

dep *args:
    pnpm install {{ args }}

update:
    pnpm --filter='./devpackages/**' --filter='./packages/**' --filter='./' update

prepare:
    just vendor sync
    just vendor patch
    just dep
    just vendor prebuild

clean:
    rm -f pnpm-lock.yaml;
    pnpm clean

# 删声明树与各包 dist。
clean-dist:
    pnpm exec devkit clean

fmt:
    pnpm exec oxfmt .

# 格式：全仓统一跑（`just fmt`）；提交前由入库的 `.githooks/pre-commit`（postinstall 自动把 `core.hooksPath` 指过去）
# 对暂存文件再跑一遍并重新暂存。不进 `just lint` 这道门（CI 也不判格式）。
# 静态检查：oxlint 单进程扫全仓（含 type-aware 规则，配置在 `devpackages/devkit/src/lint/`，其中 `rules/base.ts` 已排除 `vendor/**`）。
lint *args=".":
    pnpm exec oxlint {{ args }}

# 结构性判据（面边界 / 面入口 / 值边 / 前后端友好 / 唯一化 / 声明未用 / 扩展边界 / 部署值 …）：有违规退出 1。
# 范围：全部 workspace 包（`pnpm -r --filter ./packages/*/*`）+ 10 类全仓扫描（文档 / 部署值 / SQL 转义 / 目录名 /
# repository 字段 / 夹具 / 端点与面 / remote 读挂 / zephyr-app 上游包白名单 / 生成物与源一致）；`vendor/**`、`devpackages/**`、`apps/**`
# 不进逐包扫描。
# `--write` 删未用依赖，`--assembly` 出上游装配差集的完整报告（信息，不进退出码）；`--filter` 不缩小扫描（audit 不认它），
# 要单包跑判据就进包目录直接执行 audit/package-audit.ts。
# 逐条范围见 devpackages/devkit/.agents/standards/HOW_TO_VERIFY.md 的「范围」一节。
audit *args:
    pnpm exec devkit audit {{ args }}

# 各包构建：产物、声明与清单写回都在这一步。
build *args:
    pnpm exec devkit build {{ args }}

# 生成文档（如定义权地图）：只改生成物；手改会被覆盖，不一致由 `just audit` 判。
docs:
    pnpm exec devkit docs

# 全仓声明树的手动重建入口：正常流程不用跑它（`just build` 会自己确保）。
dts:
    pnpm exec node devpackages/dts-prepare/src/cli.ts

# 发布（唯一入口）：本地演练落本地模拟 registry（`tool/npr` 的 verdaccio，http://127.0.0.1:7677/），
# 真发 npmjs 要显式 `--registry https://registry.npmjs.org/`（CI 在版本 tag 上走的是同一条，认证用 OIDC）；
# `--dry-run` 看包名 / 版本 / dist-tag；`--force-republish` 覆盖本地同名同版本（只对 loopback 开放）。
publish-npm *args:
    pnpm exec devkit publish {{ args }}

# 发布前验收（判据 2 / 7 / 8 / 9 / 10）：人工门，不进 prepare / lint / test / build / CI。
verify-release *args:
    pnpm exec devkit verify-release {{ args }}

# 只 bump 发布集合（zephyr 家族与插件同版）；`dsh-oxc-node` 走独立版本线，不随家族版本。
version *args:
    pnpm exec devkit version {{ args }}

# 测试：四个 project（环境 × 隔离）由 `vitest.config.ts` 的 projects 决定；环境与隔离都靠文件名——
# `*.spec.dom.ts` / `*.spec.dom.tsx` → happy-dom，其余 `*.spec.ts` → node；带 `.isolate` 的走独立进程。
# 单跑一层：`just test --project ui`；按路径过滤：`just test packages/zephyr/zephyr-ui`。
test *args:
    pnpm exec vitest run {{ args }}
