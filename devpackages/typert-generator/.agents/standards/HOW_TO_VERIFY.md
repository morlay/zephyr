# 如何验证

通用规则（证据矩阵、测试落点、失败怎么处理）见根[如何验证](../../../../.agents/standards/HOW_TO_VERIFY.md)；这里只写本包特有的落点。判据与用例都在 [`src/__tests__/`](../../src/__tests__)：

1. 产物三件套与 wire 细节：`generate.spec.ts`。
2. 类型语法 → zod 的映射：`schema.spec.ts`。
3. 包反射（JSDoc → description / summary / tags）：`reflection.spec.ts`。
4. 上游判据逐条（lookup / context 两张表、`@RemoteScope`、取消通道）：`contexts-upstream.spec.ts`。
5. 对上游真产物形状的快照（逐类型 zod、三种方法的 descriptor）：`upstream-fixtures.spec.ts`。
6. 与上游 schema 声明面的口径对照：`upstream-schema-contract.spec.ts`。

命令：`pnpm exec vitest run devpackages/typert-generator`。上游同步链里它挂在 `vendor/steps.ts` 的 `prebuild` 阶段（`{ type: "typert" }`），步骤与跑法见
[`zephyr-upstream-sync` 技能](../../../../.agents/skills/zephyr-upstream-sync/SKILL.md)。
