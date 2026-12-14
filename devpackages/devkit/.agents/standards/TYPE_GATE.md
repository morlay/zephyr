# 类型门与两套检查器的覆盖差

**类型门只有一个：`just lint`。** `src/lint/rules/base.ts` 开着 `typeAware` + `typeCheck`，实跑会报 `tsc` 的诊断码并 exit 1，
CI 的 check job 里也是这一步。**不建第二道门**：没有 `just typecheck` 这条配方——两条命令守同一件事必然分叉。

## 两套后端的对照

`just lint` 走 oxlint，类型后端由 `TSRS_FAST=1` 选 `tsrs-lint`（另一条是 tsgolint）。后端是**发现覆盖差的工具**，不是门：
同一份工作树两边各跑一次，差额按下面三类读，别把条数抄成基线。

1. **从上游基类继承来的成员看不见。** `src/contract/*.contract.ts` 里 `abstract class X implements 上游契约类`，只差基类带来的
   `name` / `ctx` / `[symbols.metadata]`，一个后端报 `TS2720 … missing: …`，另一个静默通过。探针：`"name" extends keyof FileSystem`
   （`FileSystem` 继承上游 `cordis` 的 `Service`）——在这类后端下不可见。
2. **模块解析面不同（TS2307）。** 一边走到 pnpm 的 hoisted 层，另一边按包自己的 `package.json` 解析，于是「存在但该包没声明」只有后者报。
   这类在清单补上声明后自然消失，不是系统性缺口。
3. **单点类型面差异。** `agent-ex` 的测试域上下文漂移、`session-rdb` 的几处——各自独立，逐条查，别当系统性缺口。

## 结论

「oxlint 全绿」不等于「类型面没有差异」：**契约 `implements` 上游类、`Context` 边界桥这两类，要看两套后端的对照结果**。
对照是一次性的（不设配方、不写死条数）：跑一次、把差额定性到上面三类之一，再决定是否要改代码或改清单。

## 与 audit 的分工

`as unknown as` 这类双断言不在 audit 里：`typescript/no-unsafe-type-assertion` 是 lint 的 error（`src/lint/rules/typescript.ts`），
`just lint` 是唯一入口；audit 不计数，也没有基线。同理，判据的「零容忍」不靠 lint 规则兼任，两条红灯的理由不同、分开看。
