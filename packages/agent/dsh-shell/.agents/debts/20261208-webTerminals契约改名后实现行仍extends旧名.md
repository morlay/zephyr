# `WebTerminals` 契约改名后，实现行还 `extends` 旧名

状态：**已知未销账**——跨域（shell 的契约 / shell 的 ui 行 / conversation 的消费），不在搬运任务的包里
范围：`packages/agent/dsh-shell/src/ui/web-terminals.service.ts:9`（`import { WebTerminals } from "@morlay/dsh-shell/contract"`）与 `:33`（`export class WebTerminalsDefault extends WebTerminals`）
非目标：`terminal` 端点的 `RemoteStream` 同名不同义（那是本目录另一份记录）
关联：面边界与契约收口的提交 `5ddcb9db`；契约现在的家是 `packages/agent/dsh-shell/src/contract/client-terminals.contract.client.ts`

## 一、现象

任何 import `@morlay/dsh-shell/ui` 的装配在**模块加载期**就炸，整套 `describe` 一条都跑不起来：

```
TypeError: Class extends value undefined is not a constructor or null
 ❯ packages/agent/dsh-shell/src/ui/web-terminals.service.ts:33:42
 ❯ packages/agent/dsh-shell/src/ui/index.ts:7:1
 ❯ packages/agent/dsh-conversation/src/ui/shell/index.ts:20:1
```

挡住的是 `dsh-conversation` 的 5 个 dom spec：`rightbar-tabs` / `rightbar-injected` /
`rightbar-seats` / `slot-chain` / `permission-chip-ui`。

## 二、归因

契约类现在叫 `ClientTerminals`（`client-terminals.contract.client.ts`），`WebTerminals` 这个名字在
`dsh-shell/src/contract/` 下已经没有声明——所以那一行 import 解出 `undefined`，`extends` 立刻抛。
不是循环依赖，是**名字对不上**：`grep -rn "class WebTerminals\b" packages/agent/dsh-shell/src` 零命中，
而 `grep -rn "ClientTerminals" packages/agent/dsh-shell/src/contract/` 命中契约那一份。

## 三、为什么现在不能改

不在本次搬运的包里（本次是各包端点面：`dsh-setting` / `dsh-permission` / `dsh-workspace` /
`dsh-session` 等），且改它要连带确认 `ui/index.ts:7` 的转出与 `dsh-conversation` 的右栏装配。
**该谁修**：shell 域（契约改名时漏了本包 ui 的消费方）。

## 四、销账条件

1. `web-terminals.service.ts` 换成契约现在的名字，`just lint packages/agent/dsh-shell` 里
   这一处的 TS2305 消失；
2. 上面 5 个 dom spec 能进 `describe`（至少不再是加载期 TypeError）——本文件可以删。
