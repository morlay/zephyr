# @local/contract-generator

把上游的**服务面**投影成本仓的契约类：`src/contract/**` 由 `contextServices` 生成，`src/endpoint/**` 由 `hasRemoteFace` 生成，`src/ui/slots/**` 与 `src/ui/locales/**` 由 `SlotMap` / `LocaleNamespaceMap` 生成；`--convert` 把上游 client 入口拆成我们的形状（行为类 + `@Seat` 座位 + 贡献类，产物作迁移参考；落盘的实现是手写的 `zephyr-ui/src/ui/context-menus.ts` / `file-drag.ts`）。

## 与 `@local/typert-generator` 的边界

输入相同（上游源码与声明），产物与写区完全不同，所以是两个包。

- **产出**：typert 产的是**上游的**产物（`lib/typert.*.ts`，zod schema + 反射）；本包产的是**我们的**契约（`src/{contract,endpoint}/*.ts`）。
- **写区**：typert 写 `vendor/**`；本包写 `packages/**`。
- **消费者**：上游运行时读 typert；本仓业务代码读契约。

## 输入

1. `vendor/deepseek-harness/package-exports.json`：每个上游包的 `contextServices.{host,client}`（服务名 → 类型）、`hasRemoteFace`、brand 字段、`dir`。
2. **分域映射**（`src/domains.ts`）：上游包 → 本仓包，以及 `UNOWNED`（明确不承载）与 `faces` / `contractShapes` / `noBrand` / `noEvents` / `indexedAccessMembers` 这类覆盖缺省的声明。
   **不能用 `peerDependencies` 当真相源**——它记录的可能是错位（`Subprocess` 曾住在 `dsh-shell`，三个包绕道去取，而 peer 忠实记录了这个错）。
3. 上游源码（`oxc-parser`）与声明树：拿真类型。产物里的内联类型只有 `#terminal/attach:result` 这种字符串，`AbortSignal` 与泛型都对不上。

## 四条规则

1. **A**：`contextServices` 里每条 → `{键}.contract.ts`（host）/ `{键}.contract.client.ts`（client）。不裁剪：声明有什么产什么。
2. **B**：上游包 `hasRemoteFace` → 端点面（`{组名}.endpoint.ts` 三面，见[契约形态](./.agents/standards/CONTRACT_SHAPES.md)）。
3. **C**：brand（`src/brand.ts` 或包根的铸造器）单出一份 `*.brand.ts`；契约面**不转出上游类型**，消费方直连上游。**`_internal/` 已自声明同名（类型或值）的品牌名由手写物接管**，生成物不重复转出它（同一个出口两个同名导出要么 TS2308，要么值遮蔽类型 TS2749）。
4. **D**：两面的 `index.ts` 也生成（`src/server/index.ts` 不生成）；手写物只从 `_internal/index.ts` 进这一面的出口。

## 用法

```sh
# 0. 先重建声明树（同步上游之后必须先跑：生成器优先读 target/dts 镜像）
just dts

# 预演：只打印会生成什么，不落盘（缺省 --write 才是落盘）
pnpm exec node devpackages/contract-generator/src/cli.ts vendor/deepseek-harness [--owner <本仓包名>…] [上游包名…]

# 落盘（幂等：连跑两次，第二次无 diff）
pnpm exec node devpackages/contract-generator/src/cli.ts vendor/deepseek-harness --write

# 只产部分面（可重复、可逗号分隔；面清单见 src/faces.ts）
pnpm exec node devpackages/contract-generator/src/cli.ts vendor/deepseek-harness --write --face contract,contract-client --face slot-definitions

# 转换上游 client 入口（产物 *.converted.ts，缺省只打印文本）
pnpm exec node devpackages/contract-generator/src/cli.ts vendor/deepseek-harness --convert @deepseek-ai/dsh-client-ui-file-drag --write --out .scratch/converted
```

参数解析在 `src/args.ts`，面清单在 `src/faces.ts`；`cli.ts` 只负责按参数调度入口。

镜像过期时生成器**直接报错**（「声明树比上游源码旧」），不会按旧声明静默投影：先跑 `just dts` 再生成。
漏了第 0 步的症状是**契约面与端点面不同版**——端点走 typert 产物（新的），契约走镜像（旧的），表现为「上游新增的 `@Remote` 方法只有端点有」。

不用 `pnpm dlx @oxc-node/cli`：TS loader 由根 `pnpm-workspace.yaml` 的 `nodeOptions`（`--import @oxc-node/core/register`）统一挂，`pnpm exec node` 直接跑得起来。

它不是 `just build` 的一步：同步上游后要**手动**跑一次，否则 `src/{contract,endpoint}` 会停在上游的上一版。

## 迁移策略

**生成器只负责产出，不负责迁移。** 验收口径见[迁移验收](./.agents/standards/CONTRACT_MIGRATION.md)。
