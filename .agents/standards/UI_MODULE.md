# 界面模块（浏览器半）

一个界面模块 = **服务 + 位置 + 视图**，装配面只收一个 `provideXxx()`；浏览器半与宿主半靠 endpoint 面的 wire 契约对齐、互不 import。
机械判据不复述：面边界、面入口、三面文件名、`ui→host` 由 `just audit` 判；结构与面规则见[如何写](./HOW_TO_WRITE.md)。

```mermaid
flowchart LR
  H["宿主半 endpoint+server"] ---|"wire 契约（同一组名）"| C["浏览器半 ui"]
  C --> S["服务（*.service.ts）"]
  C --> L["位置（生成物 slots/*.slots.ts）"]
  C --> V["视图（*.view.tsx 座位）"]
  C --> P["装配入口（provideXxx）"]
```

- **文件后缀**：`<name>.service.ts`（有实现的跨行服务）· `<name>.store.ts`（状态，只 `inject` 契约）· `<name>.view.tsx`（座位：`@Seat(位置类, { entry })` + `extends SlotSeat`，只写 `renderSeat(props)`）· `<domain>.provide.ts`（装配函数）· `<组>.endpoint.client.ts`（RPC 浏览器半，按组名命名）。
- **契约类住 contract 面**（`src/contract/*.contract.ts`）；ui 面不放契约文件。
- **RPC 端点名字只在契约上出现**（`@RemoteGroup` / `@RemoteMethod` 一处）；注册由 `RemoteGroupsHost` / `RemoteGroupsClient` 统一做，实现行不写注册代码。
- **组面就位用读口**：消费方 `inject(RemoteGroupFaces)` 只声明要哪一组——`faceOf` 同步读、`when` 等一轮挂载、`require` / `requireNow` 未就位或面缺方法抛统一错误面 `RemoteGroupNotReadyError`；有 `remote` 的客户端形态类用 `groupFaceOf` / `requireGroupFace`。不各自判空、不写定时轮询。
- **流式方法标 `{ mode: "stream" }`**；请求形状住 endpoint 面（上游按位置传标量时用 `parameters` 声明 wire 名）。
- **位置是生成物**（`src/ui/slots/*.slots.ts`）：业务包不手写位置类、不写 slot 字符串；视图只组合、不写样式（控件与样式从 `@morlay/zephyr-ui` 取）。不带座位的注册走 `inject(SlotRegistrar)` + `ctx.effect`；root 标准源用 `@RootStandard()`。
- **右栏 tab 两段式注册**（类型 `tabs.register` + 正文 `slots.register`）+ 一个必须成立的条件（打开路径：guide 项 / 某处 `openTab(id)` / 上游 pattern）；判据——每条 `tabs.register` 要么带 `guide` 要么注释写清为什么不上，每条注册至少有一条打开路径；每包一条 spec 两段分开断言。`order` 上游占 10 / 20 / 30，我们的页排其后；`kind` 是判别符不是 id。
- **每个面一个 `provideXxx`**；剔行用 `without(实现类)`、改配置用 `configure`；**顺序是硬要求，用哨兵钉住**（漏装时 `ClientChainRequiresTheme` 报在链自己身上）；`apps/*` 只写清单（数组顺序即激活顺序，改动注释写依赖理由）。
- **面内跨目录引用走包名**（`@morlay/dsh-command/ui`），barrel 内部与同目录内才用相对路径。
- **测试走全链路，不 mock 自己的东西**：`bootTwoSided({ createHost, createClient })` + `clientWithTransport`；判据是「这条 spec 单独跑就能证明这个模块是对的」——跑不起来说明它偷偷依赖装配顺序或别的域，去补该域 testing 面的最小清单。
