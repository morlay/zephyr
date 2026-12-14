# 适配行的 configure 不收类型

状态：等上游类型面（`fromCordis` 的适配行拿不到上游 `static Config` 的类型）。

## 位置

`packages/zephyr/zephyr/src/provider.ts` 的 `ConfigOf`；适配行由 `compat/from-cordis.ts` 产出。

## 现象

`ConfigOf<P>` 取 `static Config` 或单参构造的实参类型。适配行的类是本仓 `fromCordis` 造的，上游插件的 `Config` 只在
运行期由上游 schema 校验——于是它落到 `unknown`，`configure(Adapter, { 拼错的字段 })` 编译期不报。

## 影响

适配行的配置拼写错误只能在装配期（上游 schema 报错）或运行期暴露；「错误前移到编译期」这条对这些行不成立。

## 触发条件

给某个适配行加配置（`configure(Adapter, {...})`）时。本仓目前集中在 `web-access` / `agent-loop` / `sandbox` 几处。

## 销账条件

`fromCordis` 能把上游的 `static Config` 类型带到产出的类上（上游导出可继承的 `Config` 静态面，或本仓生成器为每个
上游插件产出类型入口）。届时把 `ConfigOf` 的 `unknown` 分支删掉，判据「`configure(Adapter, { 拼错 })` 编译报错」才成立。

## 不修的理由

上游的 `Config` 是 zod schema 的**值**，不是类型（`z<Config>`），我们读不到它的输出类型；本地复刻一份就是第二个 home。
