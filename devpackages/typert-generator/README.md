# @local/typert-generator

Typert 产物生成器：把上游包的源码与声明树合成 `lib/typert.*.ts`，供远端客户端的类型与 wire 描述用。

## 安装

仓库内的 workspace 包（`private: true`），不安装、不发布：在仓库里跑命令或 import。

## 快速上手

```ts
import { generateTypert } from "@local/typert-generator";

await generateTypert({
  upstreamRoot: "vendor/deepseek-harness", // 上游 clone（产物里的 sourceLocation 相对它）
  write: true, // 缺省只返回文本（预演 / 对照）
});
```

预演（不写盘，打印产物）：

```sh
pnpm exec node devpackages/typert-generator/src/cli.ts vendor/deepseek-harness [--dts-root=target/dts] [包名…]
```

## 配置

- **`upstreamRoot`** _string_：上游 clone 的根目录；产物的 `sourceLocation.file` 相对它。
- **`dtsRoot`** _string_：显式给一份已生成的声明树；缺省自己确保（从 `cwd` 找仓库根 → 等声明树就绪 → 取 `target/dts`）。
- **`packages`** _string[]_：只处理这些包名；缺省全量。
- **`write`** _boolean_：缺省 `false`（只返回文本）；`true` 才写盘。

产物三件：`lib/typert.host.ts`（宿主面 TYPERT）、`lib/typert.client.ts`（client 面，双面包才有）、
`lib/typert.remote-client.ts`（远端客户端的 wire 描述 + `declare module` 类型增强）。

## 出口

- **`.`** _包根_：`generateTypert` 与产物类型。
- **`./cli`**：命令行入口 `src/cli.ts`。

## 兼容性与要求

1. 声明树 `target/dts` 由本包直接依赖的 `@local/dts-prepare` 自己确保，调用方不用先跑 dts 子命令。
2. TS loader 由根 `pnpm-workspace.yaml` 的 `nodeOptions` 统一挂，命令里不用 `pnpm dlx`。
3. 版本：仓库根 `pnpm` 与 Node 由 `mise` 锁定（[版本与工具链](../../mise.toml)）。

## 链接

- 维护者看[工具链层规则](../AGENTS.md)；产物与规则的取舍在[本包记录树](./.agents/)。
- 许可：[MIT](../../LICENSE)。
