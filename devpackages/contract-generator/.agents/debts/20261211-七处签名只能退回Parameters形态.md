# 生成物里仍有签名退回 `Parameters<X["m"]>` 形态

状态：未销账——生成物里仍有一批签名退回索引访问，每处各有一个当下解不掉的原因。
位置：`devpackages/contract-generator/src/project.ts` 的签名投影；找现状：`rg -n 'Parameters<|ReturnType<' packages/*/*/src/contract`。

## 现象

契约产物原则上**照抄上游签名原文**（`Parameters<>` 要读的人跳去上游看，`ReturnType<>` 还会把类型谓词压成 boolean）。退回索引访问的三条原因：

1. **cordis 的增补看不见**：上游 `.d.ts` 原文是 `register(agent: Agent): ReturnType<Context['effect']>`，本仓解析 `@deepseek-ai/cordis` 时看不到
   `fiber.ts` 里 `declare module './context.ts'` 的增补，照抄是 `TS2339`；
2. **跨包 `declare module` 增补在声明树里读不到**（如 `dsh-typert-registry` 给 `TypertRegistryContract` 加的成员）：源码树里能读到（按「模块名 + 接口名」两件判），
   `target/dts` 里的形态未验证；
3. **说明符解析不到**：签名本身完整，卡在某个名字找不到出处，于是整条被判「有拿不到出处的名字」。

## 影响

读的人要跳去上游看那条签名；`ReturnType<>` 压掉类型谓词后，实现侧无法用谓词收窄。

## 触发条件

上游成员的签名里出现上面三类形态之一（cordis 增补成员、跨包 `declare module` 成员、说明符解析不到的名字）。

## 销账条件

1. 本仓的 cordis 类型解析能看见那处增补（受 `tsconfig` 的 `paths` 与 `moduleResolution` 限制）；
2. `target/dts` 原样保留 `declare module`，并用一条用例钉住；
3. 签名里每个名字都能解析到说明符（`BUILTIN_TYPES` 也要覆盖运行时 / 宿主全局类型：`Blob` / `ReadableStream` / `FormData` …）。

## 不修的理由

口径已经是「**只有签名里真出现的名字**才参与判定」（`typeRefs` 不扫方法体）。再退一步就是「有拿不到的名字就把整条签名丢掉」——
那会连带丢掉泛型相关性与一串 import，代价比索引访问大得多。
