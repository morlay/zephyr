# 界面模块（浏览器半）

一个界面模块 = **服务 + 位置 + 视图**，装配面只收一个 `provideXxx()`。浏览器半与宿主半靠 endpoint 面的 wire 契约对齐，
两边互不 import；面的总规则见[框架层的文件布局与面规则](../../packages/zephyr/zephyr/.agents/standards/HOW_TO_WRITE.md)，这里只写浏览器半。
门禁是 `just audit`（`ui→host` 与 `server→ui` 为零）、`just lint`、包内 `pnpm exec vitest run packages/<family>/<pkg>/src/ui`。

## 目录与文件

ui 面（`packages/<family>/<pkg>/src/ui/`）按职能分文件，命名与导出的类强相关（`CommandPaletteStore` →
`command-palette.store.ts`，类名不用复数）：

| 文件后缀                  | 是什么                                                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `<name>.service.ts`       | 有实现的跨行服务（ui 自己那层的多行共享契约可跟实现写在同一份里）                                                             |
| `<name>.store.ts`         | 状态：自己管，只 `inject` 契约                                                                                                |
| `<name>.view.tsx`         | 座位：`@Seat(位置类, { entry })` + `extends SlotSeat<typeof 位置类>`，只写 `renderSeat(props)`，组件从 `@morlay/zephyr-ui` 取 |
| `<domain>.provide.ts`     | 本面的装配函数：`export const provideXxx = provide([...])`                                                                    |
| `<组>.endpoint.client.ts` | RPC 端点的浏览器半（`@RemoteClientDecorator()`），**按组名**命名                                                              |

- **契约类住 contract 面**：`@Injectable() abstract class` 与纯值令牌写在 `src/contract/*.contract.ts`，ui 面不放契约文件；
  契约当令牌、只经 `inject` 取服务，规则见[类型与令牌](./TYPES_AND_TOKENS.md)。
- **`ui` 不引包根**：包根聚合了宿主实现，引进来会把 node-only 运行时拖进浏览器；要的值放 endpoint 面（判据：`just audit` 的 `ui→host`）。
- **RPC 端点那三种文件按组名（wire 上的 `<组>`）命名，不按类名**：`endpoint/commands.endpoint.ts` · `server/commands.endpoint.ts` ·
  `ui/commands.endpoint.client.ts`——三个面同一个词干才看得出是同一组；判据见 [devkit 的三面文件名规则](../../devpackages/devkit/.agents/standards/HOW_TO_VERIFY.md)。

## RPC 端点：名字只在契约上出现

- 宿主半不手写 `handlers.register("commands/list", …)`：组名与方法名只在 `@RemoteGroup` / `@RemoteMethod` 上出现一次。注册由
  zephyr-app 两行统一做——`RemoteGroupsHost`（`provideRemoteGroups()`）登记到 `RemoteHandlers`，`RemoteGroupsClient`
  （`provideClientRemoteGroups()`）按同一份声明发布 `remote.<组>`；实现行不写注册代码。
- **导入路径**：`RemoteGroup` / `RemoteMethod` / `RemoteClientDecorator` 从 `@morlay/zephyr-app/contract` 拿，`RemoteClient`、
  `RemoteTransport`、`RemoteGroupsClient`、`RemoteGroupFaces` 从 `@morlay/zephyr-app/ui` 拿；名字沿原型链取（[装饰器的实现](../../packages/zephyr/zephyr-app/src/contract/_internal/remote-decorators.ts)）。
- **组面就位用读口**：消费方 `inject(RemoteGroupFaces)` 只声明要哪一组——`faceOf` 同步读、`when` 等一轮挂载、`require` / `requireNow` 未就位（或面缺方法）抛统一错误面 `RemoteGroupNotReadyError`；客户端形态类（手里有 `remote`）用同出口的 `groupFaceOf` / `requireGroupFace`。不各自 `remoteNamespaceOf` 判空、不写定时轮询。
- **流式方法标 `{ mode: "stream" }`**（注册走 `registerStream`，签名按实参个数分派）；**请求形状住 endpoint 面**——上游按位置传标量时用
  `parameters: ["sessionId"]` 声明 wire 名。判据：端点 spec 里 `handlers.invoke("<组>/<方法>")` 的入参与返回值。

## 位置与视图

- **位置是生成物**（`src/ui/slots/*.slots.ts`，由上游 `SlotMap` 投影；各包的 `./ui` 出口转出）：业务包不手写位置类，也不写 slot
  字符串。座位用 `@Seat(位置类, { entry })` + `extends SlotSeat<typeof 位置类>`，只写 `renderSeat(props)`（[座位与代理注册的实现](../../packages/zephyr/zephyr-ui/src/contract/_internal/slots/slot.ts)）。
  视图只组合、不写样式：控件与样式从 `@morlay/zephyr-ui` 取，业务包不定义 `*.module.css`、不写 inline `style`。
- **不带座位的注册走 `inject(SlotRegistrar)`**：`onInit(ctx)` 里 `ctx.effect(() => this.slots.register(位置类, 组件, { entry, locale, inject }))`；
  root 标准源是 `@RootStandard()` + `extends RootStandardSource`；字典是生成物里的类令牌（`inject(字典类).t`）。

## 右栏 tab：两段式注册 + 打开路径

可打开页在**注册**上是两段（类型 + 正文），另有一个必须成立的条件（打开路径）。缺任一都不报错，只是症状不同：

| 段       | 谁做                                                      | 缺了的症状                                             |
| -------- | --------------------------------------------------------- | ------------------------------------------------------ |
| 类型     | `tabs.register({ id, kind, title })`                      | `tabs.get(id)` 是 `undefined`：标签条与 guide 都没有它 |
| 正文     | `slots.register('sidebar.right.pane.tab', { key: id })`   | 页能开，但正文空                                       |
| 入口     | `register` 里的 `guide: [{ id, order, title }]`           | 类型与正文都在，但用户没有按钮能打开                   |
| 打开路径 | guide 项 / 某处 `openTab(id)` / 上游 `patterns`+`canOpen` | **死页**：注册表全绿、用户点不到、代码里也没人打开     |

- **判据 A（入口）**：每条 `tabs.register` 要么带 `guide`，要么同处注释写清「为什么不上 guide 页」——上游 `guideEntries`
  只来自 `definition.guide`，而 `tabs.entries()` 绿只说明类型注册了。
- **判据 B（打开路径）**：每条注册至少有一条打开路径（guide 项 / 某处 `openTab(id)` 或 `openContent(kind)` 调用点 / 上游按其地址
  pattern 自动打开），三者都没有就是死页，注释里点明用的是哪一条。
- **判据形态**：每包一条 spec，两段分开断言（`tabs.entries()` 含 id；`tabs.face.guide()` 含 id），见[会话模式的 tab 判据](../../packages/agent-ex/session-mode/src/ui/__tests__/panel-tab.spec.dom.ts)。
- **`order` 分档**：上游占 10（files）/ 20（terminal）/ 30（browser），我们的页排其后；**`kind` 是判别符**不是 id，同一件事的两个实现要区分 `title`。

## 装配与出口

- **每个面一个 `provideXxx`**：面内多行也合成一个，装配面只写 `...provideXxx()`；跨面不合并（server 面进 Node、ui 面进浏览器）。
  **剔行用 `without(实现类)`，改配置用 `configure`**（一次只剔一个实现类，配置对象逐键合并）。
- **顺序是硬要求，用「哨兵」而不是注释钉住**：`ui-theme` 在 `apply` 期同步读 `ctx.configForms`，`ui-layout` 同步读 `ctx.theme`，
  所以装配面必须写成「真 `configForms` → 链 → `provideTheme()` → `provideLayout()`」（[zephyr-app 的 README](../../packages/zephyr/zephyr-app/README.md)）；
  漏装时 `ClientChainRequiresTheme` 让错误报在链自己身上（[哨兵的实现](../../packages/zephyr/zephyr-app/src/ui/provide.ts)）。
- **`apps/*` 只写清单**：`appClientProviders()` 里数组顺序即激活顺序，改动要在注释写明依赖理由
  （[浏览器半的装配清单](../../apps/zephyr-custom/src/client/client.provide.ts)）。
- **按面开、按需开**（ui 给装配面、endpoint 给两端 wire 形状、testing 给下游测试）；**面内跨目录引用走包名**
  （`@morlay/dsh-command/ui`），barrel 内部与同目录内才用相对路径。

## 测试

- **走全链路，不 mock 自己的东西**：`bootTwoSided({ createHost, createClient })` + `clientWithTransport` 把 `LocalRemote` 接上——被测对象是
  「视图 → client → wire → host」这条链，把 `Remote` 或自己的服务换成 fake 等于把被测对象换掉。**判据是「这条 spec 单独跑就能证明这个模块是对的」**：
  `bootTwoSided` + 本包的 `provideXxx()` 就够；跑不起来说明它还在偷偷依赖装配顺序或别的域，去补齐该域 testing 面的最小清单。
