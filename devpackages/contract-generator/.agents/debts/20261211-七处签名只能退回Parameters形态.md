# 七处签名只能退回 `Parameters<X["m"]>` 形态

状态：未销账——7 处生成物仍退回 `Parameters` / `ReturnType` 索引访问，每处各有一个当下解不掉的原因（见下三条）
范围：`devpackages/contract-generator` 产出的契约面签名；非目标：`Parameters` 形态本身（它只是形态，不是要修的东西）
关联：[契约面迁移的验收判据](../standards/契约面迁移验收.md)

契约产物原则上**照抄上游签名原文**（`Parameters<>` 要读的人跳去上游看，`ReturnType<>` 还会把类型谓词压成 boolean）。
剩下这 7 个各有一个**当下解不掉**的原因。

## 现状（生成器读 `target/dts` 声明树之后）

```
dsh-agent/agents.contract.ts            register      ReturnType<Context['effect']>
dsh-agent/agent-presets.contract.ts     serviceFor / acquireScope
dsh-session/session-projections.contract.ts  summaryKeys
zephyr-app/slots.contract.client.ts     inject
zephyr-app/typert.contract.ts           7 个增补方法
dsh-conversation/ui-workspace.contract.client.ts  forkSession（这条本来就该用 Pick<Parameters<…>>）
```

## 三条原因

### ① cordis 的索引访问（`Context['effect']`）

上游 `.d.ts` 原文就是 `register(agent: Agent): ReturnType<Context['effect']>`。本仓解析 `@deepseek-ai/cordis` 时
看不到 `fiber.ts` 里 `declare module './context.ts'` 的增补，`Context['effect']` 是 TS2339——照抄编不过。

**销账条件**：本仓的 cordis 类型解析能看见那处增补（现在受 `tsconfig` 的 `paths` 与 `moduleResolution` 限制）。

### ② 跨包 `declare module` 增补在声明树里读不到

`typert` 的 7 个方法来自 `dsh-typert-registry` 用 `declare module '@deepseek-ai/dsh-typert-protocol'` 给
`TypertRegistryContract` 加的成员。源码树里能读到（`moduleAugmentationFiles` 按「模块名 + 接口名」两件判），
`target/dts` 里的形态还没验证过——这条要查 `dts-prepare` 是否原样保留了 `declare module`。

### ③ 说明符解析不到（`serviceFor` / `acquireScope` / `summaryKeys` / `inject`）

签名本身完整，卡在签名里某个名字找不到说明符，于是整条被判「有拿不到出处的名字」。
逐条查上游 `.d.ts` 就知道是哪个名字。

## 为什么不再「有拿不到的名字就把整条签名丢掉」

那样会连带丢掉泛型相关性与一串 import（实测 25 个文件）。现在的口径是：**只有签名里真出现的名字**才参与判定
（`typeRefs` 会扫到方法**体**，体里的类型不该有说明符），且 `BUILTIN_TYPES` 收全了运行时/宿主全局类型
（`Blob` / `ReadableStream` / `FormData` … 缺一个就让整条签名退回索引访问）。
