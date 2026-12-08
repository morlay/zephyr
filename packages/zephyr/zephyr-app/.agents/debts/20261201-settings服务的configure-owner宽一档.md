# settings 服务面的 `configure.owner` 宽一档（长期豁免）

状态：**`snapshot` 已销账**（另立契约，见下）；只剩 `configure.owner` 一处，按长期决定留着。
范围：投影契约 `packages/zephyr/zephyr-app/src/contract/settings.contract.ts`（生成物，`@Injectable({ name: "settings" })`）
与其实现 `dsh-setting` 的 `SettingDefault`。
非目标：上游 `documentPath` 的**语义**对齐（上游是 cordis profile patch 的路径，我们是 `<dataDir>/settings.toml`；成员在、语义是本装配的）。
关联：[设置视图的装配层与脱敏](../../../../agent/.agents/designs/20261122-设置视图带装配层与密钥脱敏.md) · [层能力清单](../designs/20261124-层能力清单.md)

## 已销账：`snapshot` 另立契约

`snapshot`（整份文档读口）不再是投影契约上的成员——上游 `SettingsForms` 没有它，上游的等价物是
`describe({ redactSecrets: true })` 的 `user` 字段，而那一份**已脱敏**，落盘与回写要明文。按框架层红线④，
它现在是一个独立的 `@Injectable`：`src/contract/_internal/settings-document.ts` 的 `SettingDocumentSource`
（派生名 `zephyr-setting-document-source`），由 `dsh-setting` 的 `SettingDocumentDefault` 桥接给 `SettingDefault`
的**同一份**内存文档（文档的 owner 只有它一处，适配行不存状态）。

顺带的收口：投影面就是生成物本身，所以文件尾那两条 `AssertCoveredStrict` 守卫（`SettingCovered` / `SettingNoExtra`）
连同 `SettingFace = Omit<Setting, "snapshot">` 一起删了——「上游有的一条不缺、一条不多」现在由生成器保证，
不再靠人写守卫钉（框架层判据：投影契约一律生成物）。

消费方全改注入点：`settings/describe` 端点（`describe` / `update` / `replace` 走 `Settings`，整份文档走
`SettingDocumentSource`）、`@Setting` 的 `settingRow` 模板、`dsh-permission`、`dsh-setting` 的 4 份 spec。

## 仍有的偏差：`configure.owner` 宽一档

上游 `SettingsForms.configure(presentation, owner?: Fiber)` 的第二参是 cordis `Fiber`，我们按 `object` 收。
这是**有意的**：本层不持有 cordis 的 `Fiber` 类型面（红线②：运行期语义归上游，我们只表达装配）。
生成物的签名已经是上游的 `Fiber`，实现类的宽参数能放进那个位置（方法参数双变），所以不再有守卫要豁免。
决定：**长期保留**，不引入 cordis 类型面。

## 成因（这条债怎么来的）

上游 timeline 在 `uiLanguage` getter 里读 `ctx.get("settings")?.describe({ redactSecrets: true })`
（`vendor/deepseek-harness/packages/experimental/timeline/src/index.ts:39`）；这套装配此前**没有** `describe`，
于是每轮运行算语言时抛 `TypeError: describe is not a function`，整个 turn 直接失败。

## 钉住这条路的用例

- `packages/agent/dsh-setting/src/__tests__/setting.spec.ts`「`ctx.get('settings')?.describe(...)` 读得到 locale 的 `value`」：按上游的读法读服务面；
- 同文件「`describe` 与 `snapshot` 读得到同一份写」：两个读口不漂；
- 同文件「`snapshot` 的两个入口（实现类 / 契约）读的是同一份文档」：桥接行的**同一份实例**判据；
- `packages/agent/dsh-timeline/src/__tests__/timeline.spec.ts`「上游按名字读设置面那条路走得通」：装配起来之后，一棵含 timeline 的最小树里读一次 `ctx.get("settings")?.describe(...)`（离故障最近的回归钉）。
