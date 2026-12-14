# 用 AST 合成 typert 产物（typert-generator 的机制与取舍）

状态：已实现——`generateTypert` 按 AST 合出三份产物，预演不写盘。
范围：`devpackages/typert-generator/` 的输入、产物与规则落点——为什么是纯语法合成而不是类型图。
非目标：上游 tsconfig、声明树的生成（归 `@local/dts-prepare`）、wire 语义（归上游 gateway）。
关联：[设计 scope 参数在 wire 上是 id](./20261016-scope参数在wire上是id.md) · [如何写](../standards/HOW_TO_WRITE.md) · [如何验证](../standards/HOW_TO_VERIFY.md)

## 一、决定

1. **两侧输入都是 AST 文本**：方法面取上游包源码，类型面取声明树（`dtsRoot` 入参）。理由：没有需要类型推断的场景，两边都已经摊平成 AST。
2. **不建类型图**：用 oxc 的 AST 合成。理由：逐包建一次 tsgo 类型图是分钟级，AST 全量合成只要几秒；代价是每条规则都要自己在语法层写清。
3. **产物三件**：`lib/typert.host.ts`（宿主面）、`lib/typert.client.ts`（双面包才有）、`lib/typert.remote-client.ts`（远端 wire 描述 + `declare module` 类型增强）。出口名与源文件名不同构，名称与位置由上游 `vendor/steps.ts` 显式指定。
4. **落点是上游同步链的 `prebuild` 阶段**（`{ type: "typert" }`）：前置是 sync + patch 的干净基线（上游 tsconfig 已在 patch 阶段删掉）。

## 二、现状事实

1. **入口**：`generateTypert({ upstreamRoot, dtsRoot?, write? })`；缺省只返回文本（预演 / 对照），`write: true` 才落盘。定位：`src/index.ts`。
2. **声明树由本包直接确保**：缺省走 `@local/dts-prepare` 的 `repoRootOf(cwd)` → `ensureWorkspaceDts()` → `dtsRootOf()`，调用方不需要先跑 dts 子命令；`dtsRoot` 只在对照某一份已生成的声明树或测试里显式传入。
3. **预演**：`pnpm exec node devpackages/typert-generator/src/cli.ts vendor/deepseek-harness [--dts-root=<dir>] [包名…]`。
4. **规则分在四份文件里**：`schema.ts`（类型语法 → zod）、`index.ts`（方法面与产物文本）、`reflection.ts`（JSDoc → description / summary / tags）、`ast.ts`（解析、遍历、JSDoc、位置）。

## 三、模块边界与接口

1. **`generateTypert`** 拥有：包发现、按包合成、`write` 时的落盘；不拥有：声明树怎么生成。
2. **调用方的契约**：给 `upstreamRoot`（产物里的 `sourceLocation` 相对它）；不给 `dtsRoot` 就按上面那条流程就近取；`write` 缺省为「只返回文本」。
3. **产物三件的名字与位置是契约**：改名要连带改上游 `vendor/steps.ts` 的 `{ type: "typert" }` 步骤与消费方。

## 五、验收判据

1. 产物三件的端到端形态：`pnpm exec vitest run devpackages/typert-generator` 的 `generate.spec.ts`。
2. 类型语法 → zod 的映射：`schema.spec.ts`。
3. 包反射：`reflection.spec.ts`。
4. 上游判据逐条落地：`contexts-upstream.spec.ts`。
5. 与上游真产物形状的快照、与上游 schema 声明面的口径对照：`upstream-fixtures.spec.ts` / `upstream-schema-contract.spec.ts`。

## 六、取舍

1. **建类型图再合成**：否。分钟级起步，而声明树已经把类型摊平了。
2. **本包自己生成声明树**：否。全仓声明只有一个生成者（`@local/dts-prepare` 的进程锁），本包只消费。
3. **读上游 tsconfig**：否。上游配置文件在 patch 阶段就被删掉，生成只按 AST 工作。
