# 上游「服务无成员、能力走 Slot props」的模式，契约面表达不了

状态：未定——表达方式等一个设计决定；当前按「不表达」实现（空契约 + 生成物注释）。
位置：`devpackages/contract-generator/src/project.ts` 的成员投影 · `packages/agent/*/src/contract/*.contract.ts` 的空契约。

## 现象

上游有一批服务，`Context` 里挂的类型自身没有公开成员（上游自己的注释写着 `The service has no public members.`），真实能力经 `provideRoot` 发布的
`GlobalStandardProps` / `keyedHooks` 走。契约面按「投影 `Context` 类型的成员」生成，于是得到空令牌：`export abstract class UiResponsive {}`——
字面正确（上游确实没有成员），语义不完整（消费方真正会用的那几个接口不在契约面上）。

## 影响

空令牌的语义只剩「注入用，保证装配顺序」。读代码的人不知道这是上游的形状，会当 bug 查；实现侧也不敢往空契约上加成员（那会与投影契约的语义冲突）。

## 触发条件

上游某个服务同时满足两条：`Context` 条目的类型没有公开成员；能力经由 Slot props（`GlobalStandardProps` / `keyedHooks`）发布。命中时生成物是一个空抽象类。

## 销账条件

1. 三选一定案并写进本包的规范：**不表达**（空令牌 + 生成物注释说明「上游自己无成员」）；**投影 props**（否——那几项运行期不在服务实例上，类型说有、调用时是 `undefined is not a function`）；
   **`InjectionToken`**（否——它的语义是值，而这个挂的是服务对象）。
2. 生成器按定案实现；现有空契约按定案重生成，且契约面的注释能让下一个人不问「这里为什么是空的」。

## 不修的理由

这不是生成器 bug，是**「上游的两种发布方式（服务方法与 Slot props）在契约面上各占什么地位」**这个设计问题：定一处就改全仓契约面的口径。
这一轮做的是迁移，代价（口径重定 + 全仓重生成 + 实现侧跟着改）超出范围；挂着比现在拍一个错的口径便宜。
