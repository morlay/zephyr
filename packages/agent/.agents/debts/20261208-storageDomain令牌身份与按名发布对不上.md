# `storageDomain` 的令牌身份与按名发布对不上

状态：**已知未销账**——跨三个包，本次只做端点面搬运，不在这条链上动刀
范围：`packages/agent/dsh-storage/src/contract/domain-facility.contract.ts:9`（`@Injectable({ name: "storageDomain" }) abstract class DomainFacility`）、`packages/agent/dsh-storage/src/storage-domain.service.ts:54-57`（`ctx.reflect.provide("storageDomain", …)`）、`packages/agent/dsh-workspace/src/workspace.service.ts:11`（`storageDomain = inject(DomainFacility)`）
非目标：`workspaceFiles` 的 wire 形参名（`workspaceFileScopeId` 对宿主形参 `sessionId`）——那是另一条，见本目录外的 workspace 记录缺口
关联：[契约生成器](../../../../devpackages/contract-generator/src/generate.ts) 的值令牌判据（`5bc94d0f`）、改令牌名的提交 `4bf22ee6`

## 一、现象

任何装 `Workspace` 的装配在 `bootstrapApplication` 期就抛：

```
没有提供者：storageDomain（Workspace 需要它）
装配里现有：… zephyr-storage, zephyr-storage-domain-default, storage-json …
```

红的用例（`git status` 三个包都干净，即 HEAD 状态）：

| 位置                                                                                                   | 条数 |
| ------------------------------------------------------------------------------------------------------ | ---- |
| `packages/agent/dsh-workspace/src/__tests__/workspace-storage.spec.ts:40`                              | 2    |
| `packages/agent/dsh-skill/src/__tests__/session-endpoints.spec.ts:74`                                  | 5    |
| `packages/agent/dsh-conversation/src/__tests__/deliverable.spec.ts:23`、`api-session-host.spec.ts:115` | 3    |

## 二、归因

`inject(DomainFacility)` 按**令牌身份**找；提供方是 `StorageDomainDefault` 在 `onInit` 里按**名字**发布，而它 `new` 的是上游类（`import { DomainFacility } from "@deepseek-ai/dsh-storage-domain"`），不是契约类。两条路要接上，只有两种改法：

- 装配期把「名字 → 令牌」补上（`adoptNamedServices` 那条机制）——要证明它对「值令牌 + 行发布」这一形态成立；
- 或让契约退回值令牌形态——那要推翻 `5bc94d0f` 的判据（上游声明身份是「值」时才出 `InjectionToken`）。

`4bf22ee6` 换掉了令牌名，`5bc94d0f` 换掉了令牌形态，两块拼起来正好缺这条接缝。

## 三、为什么现在不能改

代价明确超出本次范围：动令牌形态要重跑 `packages/zephyr` 的 bootstrap spec 与 `packages/dsh-bundle` 的装配回归，且 `Workspace` 是全仓最深的消费者之一；本次任务是端点面的搬运。

**该谁修**：storage 域（`dsh-storage` 的令牌形态与 `storage-domain.service.ts` 的发布方式）主修，workspace 域跟。

## 四、销账条件

1. `dsh-workspace/src/__tests__/workspace-storage.spec.ts` 两条绿；
2. 加一条**跨行**装配用例：`provideStorage(...)` + `Workspace` 同装配，`app.get(DomainFacility)` 与 `inject(DomainFacility)` 都解析得到；
3. 上表四个 spec 文件全绿——本文件可以删。
