# 契约形态、词汇与签名漂移

写实现或迁移一个包之前先读那个包的契约面确认**形态**，别从报错反推。形态决定实现侧与测试侧怎么改；改错法得到的是「名字没跟上的值」那类报错
（`[compat] 契约不是可构造的类（收到 undefined）` 与 `Class extends value undefined` 是同一类症状）。

## 契约的三种形态

- **抽象类**（`export abstract class X { abstract … }` + `@Injectable({ name })`）：实现侧照旧 `fromCordis(契约, 上游类)` / `extends` / `inject`；测试侧 `app.get(X)` 与 `instanceof` 都成立。
- **值令牌**（`export const X = InjectionToken<T>("<注册名>")`）：契约没有实现类，`extends` / `new` 都不成立；`{ provide, useClass }` 这条路不存在，`useFactory` 也拿不到 ctx（装配器传的是 `undefined`）。
  唯一通路是行在 `onInit` 里按**注册名**发布：`ctx.reflect.provide("<注册名>", 实例)`，注册名必须与上游 `apply` 里 `provide(<同一个名字>, …)` 一致。测试侧 `expect(app.get(X)).toBeInstanceOf(X)` 恒假（令牌是空类），按方法面判，或对照上游实现类。
- **纯接口 / 纯类型转出**（只有 `export type { X } from "…"`）：消费方**不能当值用**，`inject` / `extends` 都不可行。这通常说明上游那一面不是服务——令牌要么在本仓 `_internal/` 自造，要么整条面不存在。

## 词汇不随契约类转出

契约面**不转出上游类型**（`renderTypeReexports()` 返回空）：消费方直连上游，门面不当类型中转站。
要转出的上游词汇放在该面的 `_internal/<面>-vocabulary.contract.ts`，由 `_internal/index.ts` 统一转出。例：`packages/agent/dsh-permission/src/contract/_internal/permission-vocabulary.contract.ts`（`ApprovalPolicy`）、
`packages/agent/dsh-workspace/src/contract/_internal/workspace-vocabulary.contract.ts`（`WorkspaceDomainState`）。手写物只有 `_internal/` 一个合法的家，理由写在该文件的头注里。

## 签名照原文抄，只补可选标记

签名抄上游原文，不用 `Parameters<>` / `ReturnType<>` 包装（包装会压掉类型谓词）。唯一允许的改写是 `stripParameterDefaults`：上游的默认值形参（`options: X = {}`）
渲染成 `options?: X`——默认值是实现的事，「可以省」是契约的事。看到这类 diff 不当回归查，判据只有一条：与上游 `.d.ts` 是否一致。

退回索引访问的那几处与三条原因见[生成器的判断模型](./GENERATOR_JUDGMENTS.md)的「读不到的类型」与「源码就是答案，不重建类型」。

## 同名冲突：包内起别名

契约类名与上游类同名时，包内必须给上游那份起别名（`import { X as UpstreamX }`），包根转出也要错开（`export { X as XUpstream } from "<上游>"`），
否则 `export * from "./contract/index.ts"` 与显式 `export { X }` 抢同一个名字，拿到哪个取决于转出顺序。生成器侧的同一问题由 `render.ts` 的 `upstreamAliasOf` 处理（加 `Upstream` 后缀）。

## 跨包引用走出口，不靠补全

生成器把上游说明符改写成**承载者出口**（非承载者不许直连上游）；承载者的出口不替别的包补名字——`index.ts` 里只保留本次生成的文件与 `_internal/` 的转出。
所以「A 的产物要 B 的某个名字」这种需求，处置是：那个名字要么由 B 的生成规则产、要么搬进 B 的 `_internal/`，别手改 B 的生成物。
