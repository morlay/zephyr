# @local/contract-generator

把上游的**服务面**投影成本仓的契约类。

## 与 `@local/typert-generator` 的边界

| | typert-generator | contract-generator |
| --- | --- | --- |
| 产出 | **上游的**产物（`lib/typert.*.ts`，zod schema + 反射） | **我们的**契约（`src/{contract,endpoint}/*.ts`） |
| 写区 | `vendor/**` | `packages/**` |
| 消费者 | 上游运行时 | 本仓业务代码 |

输入相同（上游源码），产物与写区完全不同——所以是两个包。

## 输入

1. `vendor/deepseek-harness/package-exports.json`：每个上游包的 `contextServices.{host,client}`（服务名 → 类型）、
   `hasRemoteFace`、brand 两字段、`dir`。
2. **分域映射**（`src/domains.ts`）：上游包 → 本仓包。
   **不能用 `peerDependencies` 当真相源**——它记录的可能是错位（`Subprocess` 曾住在 `dsh-shell`，
   三个包绕道去取，而 peer 忠实记录了这个错）。
3. 上游源码（`oxc-parser`）：拿真实类型。产物里的内联类型只有 `#terminal/attach:result` 这种字符串，
   `AbortSignal` 与泛型都对不上。

## 四条规则

| 规则 | 判据 | 产物 |
| --- | --- | --- |
| A | 上游包在 `contextServices` 里有条目 | `<name>.contract.ts`（host）/ `<name>.contract.client.ts`（client） |
| B | 上游包 `hasRemoteFace` | `<组名>.endpoint.ts` |
| C | 有 brand | contract 面 re-export（判据要求，不看是否有人用） |
| D | — | 两面的 `index.ts` 也生成（避免偏移） |

## 用法

```sh
# 0. 先重建声明树（同步上游之后必须先跑：生成器优先读 target/dts 镜像）
just dts

# 预演：只打印会生成什么，不落盘
pnpm exec node devpackages/contract-generator/src/cli.ts vendor/deepseek-harness

# 落盘（幂等：连跑两次，第二次无 diff）
pnpm exec node devpackages/contract-generator/src/cli.ts vendor/deepseek-harness --write
```

镜像过期时生成器**直接报错**（「声明树比上游源码旧」），不会按旧声明静默投影：判据只比 mtime，而 `sync` 的
`git reset --hard` 只写变化的文件，所以「同步到新版本」一定表现为源码比镜像新。漏了第 0 步的症状是**契约面与
端点面不同版**——端点走 typert 产物（新的），契约走镜像（旧的），表现为「上游新增的 `@Remote` 方法只有端点有」。

不用 `pnpm dlx @oxc-node/cli`：TS loader 由根 `pnpm-workspace.yaml` 的 `nodeOptions`（`--import @oxc-node/core/register`）统一挂，
`pnpm exec node` 直接跑得起来；而 `pnpm dlx` 在本机会先解析 `pnpm-workspace.yaml` 并失败（与 `pnx` 同一处解析器问题）。

它不是 `just build` 的一步：同步上游后要**手动**跑一次，否则 `src/{contract,endpoint}` 会停在上游的上一版
（症状是「上游有、我们没有」的契约差集红，或 new 的 `@Remote` 方法在前端 404）。

## 迁移策略

**生成器只负责产出，不负责迁移。** 生成物与手写版先逐字对比，确认语义等价后人工替换。
替换之前 lint 会挂（契约面还不完整），那是预期的迁移清单。