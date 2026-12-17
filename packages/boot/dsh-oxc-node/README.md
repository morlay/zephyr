# @morlay/dsh-oxc-node

本仓库的 TS 运行时入口：注册 Node 的 module hooks，让 `node_modules` 下的 `.ts` / `.tsx` 也能直接跑（ESM only）。「源码面」（`exports` 指向 `src/*.ts` 的包）因此在壳与宿主里都能直接加载。

## 安装

```sh
pnpm add -D @morlay/dsh-oxc-node
```

Node 内建的 type stripping 拒绝对 `node_modules` 里的文件动手，`@oxc-node/core` 也刻意放行那类文件；这里自己注册 hooks、直接调 `oxc-transform`。

## 快速上手

```sh
node --import <本包>/register.mjs <入口>
```

本仓里由三处按路径取用：壳（`@morlay/zephyr-desktop-shell`）交给宿主与子进程；启动器（`zephyr preview`）与桌面 dev（`@morlay/zephyr-desktop-bundle`）加载闭包里的 `.ts`。能力包不依赖它——它们本身就是被加载的源码面。

## 配置

- **`DSH_TS_DEBUG`** _`0` | `1`_：`1` 时把「挂上 / 转译了哪个」打到 stderr，平时安静。

## 对外入口

- **`.`**：没有导出，import 一次即注册 hooks（挂上就生效）。

## 兼容性与要求

- Node ≥ 24.11.0；只处理 ESM，按 ESM 交回 Node（不看包自己的 `type`）。
- 依赖线：`oxc-transform` 与 `@oxc-project/runtime` 同一条 minor（版本只在 `pnpm-workspace.yaml` 的 catalog）；降级或升级要同笔改 `register.mjs`。
- 装饰器按 legacy 转译（`decorator: { legacy: true }`），`target: "es2022"`。

## 深入

版本线约束、转译约定与冒烟口径见[设计 loader 与 oxc 版本线](./.agents/designs/20261114-loader与oxc版本线.md)。
