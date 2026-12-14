# `RemoteResultWire` 跨包口径不一致（会话面裸值 vs 自研端点包装）

状态：未销账——能力层的端点组一律**裸值**（`RemoteResult` 是客户端面 `faceOf` 的包装，不进契约）；包装只剩扩展层的自研管理组。
位置：裸值一侧 `packages/agent/dsh-session/src/endpoint/session.endpoint.ts` + `packages/agent/dsh-conversation/src/ui/remote-session.ts`；包装一侧 `packages/agent-ex/session-rdb/src/endpoint/session-admin.endpoint.ts` 与同包的 `session-edit.endpoint.ts`。

**现象**

同一个仓库里两种返回口径并存：

- **裸值**：`session` / `commands` / `workspaceFiles` / `workspace` 这些组——宿主是真相，`RemoteResult` 只是客户端面 `faceOf` 的包装；判据是 `AssertWireFace`（形参 + 返回双向）。
- **包装**：`sessionAdmin` / `session-edit` 的每个方法声明回 `RemoteResultWire<T>`，宿主实现自己包 `{ ok, value }`。处数会漂（自研组逐个在迁移），不写死：现算 `rg -c 'RemoteResultWire' packages/agent-ex/session-rdb/src`。

**影响**

写第二个消费方的人得先看那个端点属于哪一类，才知道要不要解包；跨组统一处理（通用重试 / 错误提示 / 按 `ok` 分派的中间层）会对其中一半失效。它也让「守卫」这件事分叉：裸值那侧能对宿主类投影，包装那侧没有上游 wire 面可比。

**为什么暂并存**

包装的那几组是**纯自研组**（上游没有对应的 wire 面）：它们的判据是「descriptor 参数名 + 宿主入参映射」的 spec，而不是类型守卫。统一口径要等那批迁移收尾后一起改裸值并补 spec；先改形状等于「没有判据的重构」。

**触发条件**

出现跨组统一的返回处理（重试 / 错误提示 / 中间层），或开始给这些自研组写「descriptor 参数名 + 宿主入参映射」的 spec 时。

**销账条件**

Done when：`rg -c 'RemoteResultWire' packages/agent-ex/session-rdb/src` 为 0，且那几个组各自有「descriptor 参数名 + 宿主入参映射」的 spec；`packages/agent/dsh-session/src/endpoint/session.endpoint.ts` 里仍然是裸值（不许反向统一成包装）。
