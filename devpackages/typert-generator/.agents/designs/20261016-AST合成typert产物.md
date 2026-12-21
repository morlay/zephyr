# 用 AST 合成 typert 产物

状态：已实现——`generateTypert` 按 AST 合出三份产物，预演不写盘。
上行：[工具链层](../../../.agents/designs/20261113-工具链层.md)
关联：[声明树与进程锁](../../../dts-prepare/.agents/designs/20261221-声明树与进程锁.md) · [ADR 上下文参数在 wire 上是 id](../adrs/20261221-上下文参数在wire上是id.md) · [如何写](../standards/HOW_TO_WRITE.md) · [如何验证](../standards/HOW_TO_VERIFY.md)

## 背景与问题

typert 产物的方法面在上游源码、类型面在声明树，两边都已摊平成 AST，而逐包建一次 tsgo 类型图是分钟级。约束：不建类型图、不依赖任何 TypeScript 版本；声明树只有一个生成者。范围：`devpackages/typert-generator/` 的输入、产物与规则落点——为什么是纯语法合成而不是类型图。非目标：上游 tsconfig（patch 阶段就删掉了）；声明树的生成（[声明树与进程锁](../../../dts-prepare/.agents/designs/20261221-声明树与进程锁.md)）；wire 语义（归上游 gateway）。

## 现状事实

1. **入口**：`generateTypert({ upstreamRoot, dtsRoot?, write? })`；缺省只返回文本（预演 / 对照），`write: true` 才落盘。定位：`src/index.ts`。
2. **声明树由本包直接确保**：缺省走 `@local/dts-prepare` 的 `repoRootOf(cwd)` → `ensureWorkspaceDts()` → `dtsRootOf()`，调用方不需要先跑 dts 子命令；`dtsRoot` 只在对照某一份已生成的声明树或测试里显式传入。
3. **预演**（不写盘）：命令行收上游根、可选的声明树根与包名。
4. **规则分在四份文件里**：`schema.ts`（类型语法 → zod）、`index.ts`（方法面与产物文本）、`reflection.ts`（JSDoc → description / summary / tags）、`ast.ts`（解析、遍历、JSDoc、位置）。
5. **产物三件**：`lib/typert.host.ts`（宿主面）、`lib/typert.client.ts`（双面包才有）、`lib/typert.remote-client.ts`（远端 wire 描述 + `declare module` 类型增强）；出口名与源文件名不同构，名称与位置由上游同步清单显式指定。

## 设计与边界

1. **两侧输入都是 AST 文本**：方法面取上游包源码，类型面取声明树（`dtsRoot` 入参）。理由：没有需要类型推断的场景，两边都已经摊平成 AST。
2. **不建类型图**：用 oxc 的 AST 合成。理由：逐包建一次 tsgo 类型图是分钟级，AST 全量合成只要几秒；代价是每条规则都要自己在语法层写清。
3. **产物三件的名字与位置是契约**：改名要连带改上游同步清单的 `{ type: "typert" }` 步骤与消费方。理由：出口不同构，只有显式指定才不靠猜。
4. **落点是上游同步链的 `prebuild` 阶段**：前置是 sync + patch 的干净基线。理由：生成物要在上游换版之后一次生成出来，不靠人记得跑。

```mermaid
flowchart LR
  UP[上游包源码] --> GEN[generateTypert：AST 合成]
  DTS[@local/dts-prepare 的 target/dts] -->|ensureWorkspaceDts| GEN
  GEN --> HOST[lib/typert.host.ts]
  GEN --> CLIENT[lib/typert.client.ts]
  GEN --> REMOTE[lib/typert.remote-client.ts]
  UP --> SCHEMA[schema.ts：类型语法 → zod]
  SCHEMA --> GEN
```

1. **`generateTypert`** 拥有：包发现、按包合成、`write` 时的落盘；不拥有：声明树怎么生成；依赖方向：`→ dts-prepare`（声明树）、`→ 上游源码`（按路径读，不 import）；接缝：`generateTypert({ upstreamRoot, dtsRoot?, write? })`。
2. **`schema.ts`** 拥有：类型语法 → zod（每种 TS 类型节点一种映射、修饰符、递归 `z.lazy`）；不拥有：方法面与产物文本；接缝：类型节点输入 → zod 文本。
3. **`reflection.ts`** 拥有：包反射（JSDoc → description / summary / tags、成员签名）；不拥有：AST 机械活；接缝：`src/index.ts` 调它。
4. **`ast.ts`** 拥有：解析、遍历、JSDoc、位置；不拥有：任何产物规则；接缝：其余三份文件共用的读口。

## 接口与契约

1. **调用方的契约**：给 `upstreamRoot`（产物里的 `sourceLocation` 相对它）；不给 `dtsRoot` 就按「`repoRootOf` → `ensureWorkspaceDts` → `dtsRootOf`」就近取；`write` 缺省为「只返回文本」。
2. **产物三件**：`lib/typert.host.ts` / `lib/typert.client.ts`（双面包才有）/ `lib/typert.remote-client.ts`；名字与位置由同步清单指定，是契约。
3. **上下文参数在 wire 上是 id**（`@RemoteScope` receiver 与命中宿主对象类型的 lookup 参数）：descriptor 的 `wire` 取查找表的键，客户端 schema 按 id 的类型生成——见 [ADR 上下文参数在 wire 上是 id](../adrs/20261221-上下文参数在wire上是id.md)。

契约变更：无。

## 行为与边界

1. 缺省只返回文本（预演 / 对照）；`write: true` 才落盘。
2. 声明树缺时本包自己确保（`ensureWorkspaceDts`），调用方不必先跑 `just dts`。
3. 不读上游 tsconfig：上游配置在 patch 阶段就被删掉，生成只按 AST 工作。
4. 不依赖任何 TypeScript 版本：两侧输入都是文本。

## 验收与验证

1. 产物三件的端到端形态。
2. 类型语法 → zod 的映射。
3. 包反射（JSDoc → description / summary / tags）。
4. 上游判据逐条落地（lookup / context 两张表、`@RemoteScope`、取消通道）。
5. 与上游真产物形状一致、与上游 schema 声明面的口径一致。

## 取舍

1. **建类型图再合成**：否掉——分钟级起步，而声明树已经把类型摊平了。
2. **本包自己生成声明树**：否掉——全仓声明只有一个生成者（`@local/dts-prepare` 的进程锁），本包只消费。
3. **读上游 tsconfig**：否掉——上游配置在 patch 阶段就被删掉，生成只按 AST 工作。

## 风险、已知限制与未决问题

1. **已知限制：每条规则都要在语法层自己写**：没有类型推断兜底，语法层的边角（修饰符、递归、内联类型）都要显式处理；漏一条就是产物形状错，由「与上游真产物形状一致」那条兜。
2. **未决问题**：无。
