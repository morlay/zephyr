# 如何验证

通用部分（证据矩阵、测试落点、浏览器半的判据）在[根规范](../../../../../.agents/standards/HOW_TO_VERIFY.md)；这里只写本包特有的接缝与判据。

命令：`pnpm exec vitest run packages/zephyr/zephyr-ui`（从仓库根）；产物面 `just build`。

## 接缝与对应 spec

| 接缝                                                               | 行为判据                                                                                                                                   | spec                                                                                                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 插槽位置类型面（`src/contract/_internal/slots/`）                  | 位置是注入令牌、座位 owner 由位置约束、字典键域、作用域声明                                                                                | `src/contract/_internal/slots/__tests__/slot-types.spec.ts`                                                                                     |
| `Slots` 契约面与 `installScope`                                    | 九个成员可调用、`register` 收声明 options、`installScope` 的撤销归行 fiber、`installLocale` 按上游语义抛错                                 | `src/ui/__tests__/slots.spec.dom.ts`                                                                                                            |
| 位置声明与注册时序                                                 | 位置声明晚于 `inject` 注册时，声明出现后把注册装上                                                                                         | `src/ui/__tests__/slots-late-declaration.spec.dom.ts`                                                                                           |
| 声明式座位与代理注册（`@Seat` / `@FactorySeat` / `@RootStandard`） | 座位按位置类注册进上游 `SlotRegistry`、`children` 由元数据声明、list 条目 id 由座位类名推导、条目身份取生成物常量表、root 标准源可单独声明 | `src/ui/__tests__/slot-registrar.spec.dom.tsx`、`src/ui/__tests__/slot-root-only.spec.dom.tsx`                                                  |
| 换作用域（切会话）                                                 | 换掉 `session` adapter 后界面真的重新渲染                                                                                                  | `src/ui/__tests__/slot-scope-swap.spec.dom.tsx`                                                                                                 |
| 作用域台账与渲染冒烟                                               | 上游行直连 `installScope` 也进台账、换 key 时 `mounted` 跟着变、右栏渲染出在屏会话；链装配 → root 注册 → `UiRenderer.mount` 出内容         | `src/ui/__tests__/scope-ledger.spec.dom.ts`、`src/ui/__tests__/render.smoke.spec.dom.ts`                                                        |
| 右栏动作面                                                         | 必填配置缺失在构造期抛；渲染期建 surface 不写「在屏」源                                                                                    | `src/ui/__tests__/config.spec.ts`、`src/ui/__tests__/surface-adopt.spec.dom.ts`                                                                 |
| 跨行共享注册表                                                     | 一份实例两个入口：「上游 provide 名 → 同名令牌」                                                                                           | `src/ui/__tests__/shared-registry-tokens.spec.ts`                                                                                               |
| 文档标准源与贡献                                                   | 渲染期文档级 props（portal / viewport）由挂载发出去                                                                                        | `src/ui/__tests__/document-props.spec.dom.tsx`                                                                                                  |
| 控件（`src/components/`）                                          | 图标按钮的无障碍名与 ref 落点、`data-role` 身份标记、按钮文字不换行                                                                        | `src/components/__tests__/controls.spec.dom.tsx`、`src/components/components/__tests__/*.spec.dom.tsx`（每件一条：`data-role` + 无障碍 + 交互） |
| 行为层（`src/components/behavior/`）                               | 相对时间分档、菜单条目落成行（node 环境、无 `@testing-library`）                                                                           | `src/components/behavior/__tests__/relative-time.spec.ts`、`menu-entries.spec.ts`                                                               |

## 环境与辅助

- **环境由文件名声明**：`.spec.dom.ts(x)` → happy-dom，其余 → node（[收集规则与 projects](../../../../../vitest.config.ts)）；**不写** `// @vitest-environment` 文件头。
- **收尾不写 `afterEach`**：`describe` / `test` 从 `@morlay/zephyr-ui/testing` 取，那份 `test` 上挂着 `auto: true` 的 `rtlCleanup`（`cleanup()`）与 `stubRestore`（还原 `vi.stub*` / `spyOn`）——import 哪份 `test` 就带哪份收尾。
- **装配替身**放 `src/ui/__tests__/support/stubs.ts`：`ConfigFormsStub`（恒空不可写表单）与 `RemoteStub`（上游 `locale` / `theme` 的 `inject` 名单里点名的那个名字）。UI 机制不认识 client 能力（`remote` / `configForms` 的真实现归 `@morlay/zephyr-app`），用例显式把它们写进清单。
- **最小装配的 absent scope**：`src/testing/absent-scope.ts` 的 `provideAbsentScope()`（`session` 空 adapter，注册/渲染冒烟的前置条件）。
- 本包没有 `tsdown.config.ts`：构建走仓库根 `just build`，产物是**普通 ESM 库**，不含模块注册外壳。

## 本包特有的判据

- **UI 机制不依赖 client 能力**：`rg -n 'from "@morlay/zephyr-app' packages/zephyr/zephyr-ui/src` 零命中（`@morlay/zephyr-app` 单向依赖本包）。
- **机制只住一处**：`rg -n 'class Slots|installScope|createSlotRenderer' packages/zephyr/zephyr-app/src` 零命中。
- **类型门**：`TSRS_FAST=1 pnpm exec oxlint packages/zephyr/zephyr-ui/src` 零 error。
