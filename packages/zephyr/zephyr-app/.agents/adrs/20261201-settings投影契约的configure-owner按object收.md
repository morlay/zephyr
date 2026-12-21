# settings 投影契约的 `configure.owner` 按 `object` 收

状态：已采纳——长期保留；本层**不引入 cordis 的 `Fiber` 类型面**
背景：上游 `SettingsForms.configure(presentation, owner?: Fiber)` 的第二参，我们按 `object` 收——这不是漏写类型，是框架层红线 2 的落地。
范围：[生成物契约](../../src/contract/settings.contract.ts)（`@Injectable({ name: "settings" })`）与 `dsh-setting` 的 `SettingDefault` 实现的签名差异
非目标：`documentPath` 的语义对齐（上游是 cordis profile patch 的路径，我们是 `<dataDir>/settings.toml`；成员在，语义是本装配的）
关联：[设置视图的装配层与密钥脱敏](../../../../agent/.agents/designs/20261122-设置视图带装配层与密钥脱敏.md) · [层能力清单](../designs/20261124-层能力清单.md)

## 决定

1. 生成物契约（`settings.contract.ts`）写 `configure(presentation, owner?: Fiber)`：生成器按上游声明投影，`Fiber` 类型由上游带入。
2. 我们的实现（`SettingDefault`）写 `configure(presentation, owner?: object)`：本层只表达「有位可选参与方」，不持有 cordis 的 `Fiber` 类型面。
3. 方法参数是双变的：宽参数（`object`）能放进上游 `Fiber` 那个位置，所以**没有守卫要豁免**——「上游有的一条不缺」由生成物保证，不必再手写 `AssertCoveredStrict`。

## 考虑过的选项

1. **把 `Fiber` 引进契约实现**：否——框架层红线 2：运行期语义（容器生命周期、fiber、`effect`、waterfall）归上游 `@deepseek-ai/cordis`，这一层只表达装配；把 `Fiber` 引进契约实现，等于在本层认领一份上游运行期的类型面——它一变，我们要跟着改的就不止装配表达。代价只有一个：读实现签名的人看不到 `Fiber` 这个词；补偿是契约面（生成物）上写着上游原样签名，两处一对照就清楚。

## 后果

1. 框架层决定引入 cordis 类型面（届时两边都写 `Fiber`，本 ADR 作废）。
2. 上游把 `configure` 的 `owner` 换成非 fiber 的形状（届时按上游新声明投影，实现跟着收窄）。

## 判据

1. 上游 `timeline` 的 `uiLanguage` getter 里读 `ctx.get("settings")?.describe({ redactSecrets: true })`（[上游真源](../../../../../vendor/deepseek-harness/packages/experimental/timeline/src/index.ts)），这条读法下拿得到 `describe` 且不抛 `TypeError: describe is not a function`。
2. `dsh-setting` 与 `dsh-timeline` 按名字读 `settings` 服务面走得通。
