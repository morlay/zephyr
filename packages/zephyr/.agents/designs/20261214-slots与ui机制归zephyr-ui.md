# slots 与 UI 机制归 zephyr-ui

状态：实施中——机制与契约已迁入 `zephyr-ui`（上层引用改指与行为/渲染分层在进行）。
范围：UI 机制与呈现（slots / renderer / slot 装饰器 / view / layout / theme / locale / shortcuts / context-menu / file-drag / responsive / sidebar-right / tabs）的宿主、UI 令牌契约的归属、插槽类型面的来源、`zephyr-ui` 无消费者件的处置。
非目标：不改上游渲染器与上游 `ui-*` 组件的行为；不改 client 能力（connection / remote / resources / storage / projection）的语义。
关联：[插槽类型面自建不用接口合并](./../adrs/20261214-插槽类型面自建不用接口合并.md) · [slot 定义从上游投影](../../../../devpackages/contract-generator/.agents/designs/20261214-slot定义从上游投影.md) · [行为与渲染分层](../../zephyr-ui/.agents/designs/20261214-行为与渲染分层.md)

## 一、决定

1. **机制全迁**：UI 机制与呈现归 `zephyr-ui`；`zephyr-app` 的 `./ui` 出口只留 client 能力，出口名不变。理由：「ui 层不设计 ui/ux」只有把渲染与 slot 机制整件搬走才成立。
2. **契约随机制走**：分域表里 UI 面那批上游包的 owner 改成 `@morlay/zephyr-ui`，生成物落到 `zephyr-ui` 的契约面；`zephyr-ui` 切断对 `zephyr-app` 的依赖，`zephyr-app` 单向依赖 `zephyr-ui`。理由：一个能力只有一个 owner。
3. **插槽位置以句柄声明，不用接口合并**：生成器按声明者包出位置定义模块，注册与渲染按句柄走，运行期仍交给上游 `slots` 服务。理由：强类型且无中心耦合。
4. **禁「往别人的接口里合并成员」做成 oxlint 插件规则**：新插件 `devpackages/devkit/src/lint/zephyr-types.ts` 的 `zephyr-types/no-module-augmentation`，按域配置写进 `rules/typescript.ts`；仓内现有四类写法一并清零，`declare module "*.module.css"` 这类通配模块声明不在禁列。理由：能机械检查的规则必须做成工具。
5. **`zephyr-ui` 仍是库加装配函数**：出 `provideUi()` 一族的清单，由装配层写进 providers；不写 `dsh.client`。理由：本仓装配不经过上游 Loader，行字段没有消费者。
6. **零消费者的件先删**：迁入之前先把 `zephyr-ui` 里仓内没人用的出口与实现删掉（清单见 `zephyr-ui` 的分层设计），不留着等将来。理由：YAGNI，且它们会干扰行为/渲染分层的接缝。
7. **一次搬完**：不留过渡出口，UI 引用一次改指 `zephyr-ui`。理由：过渡期两处都能 import，判据与文档要写两遍。

## 二、现状事实

1. **一件事两个家**：`zephyr-app/src/ui` 同时装 client 能力与 UI 机制；`zephyr-ui` 只是组件库。定位：两份 `AGENTS.md` 的域表。
2. **依赖是反向的**：`zephyr-ui` 依赖 `zephyr-app` 只为取四个派生类型（`InjectFace` / `PropsRenderFactories` / `Translate` / `PropsRuntime`）。定位：`zephyr-ui/src/client/contract/slots-props.contract.ts`。
3. **UI 令牌有消费者留在 client 侧**：`remote-access` / `resources` 等服务要向 root 标准源提供 props。定位：`zephyr-app/src/ui/*.service.ts` 的 `inject(Slots)`。
4. **装配不走 Loader**：浏览器半的清单由装配层手写。定位：`apps/zephyr-custom/src/client/client.provide.ts`。
5. **插槽位置没有生成物**：键、`kind`、`scope`、owner props 与父子边都靠手写，写错只在运行期表现为「位置空着」。定位：`rg -n 'interface SlotMap' packages`。

## 三、模块边界与接口

```mermaid
flowchart LR
  APP[apps/* 装配层] --> ZUI[zephyr-ui：UI 机制与呈现]
  APP --> ZA[zephyr-app：client 能力]
  ZA --> ZUI
  ZUI --> ZEPHYR[zephyr 框架内核]
  ZUI --> UP[vendor 上游 ui-* / ui-slots / ui-renderer]
  ZA --> UPA[vendor 上游 connection / remote / resources]
```

1. **`zephyr-ui`** 拥有：插槽位置定义、注册与渲染、装饰器与 view、布局与主题/字典/快捷键/右键菜单/文件拖拽/响应式/右栏动作面的适配、UI 令牌契约；不拥有：任何域的座位与数据、业务文案；依赖方向：`→ zephyr`、`→ 上游 ui-*`；接缝：上游 `SlotCore` 的擦除面与上游组件。
2. **`zephyr-app`** 拥有：连接、传输、远端、资源、凭证、设置宿主面、存储代理、投影容器；不拥有：渲染、插槽机制、主题与布局；依赖方向：`→ zephyr-ui`（为了拿 UI 令牌提供 root 标准源）；接缝：契约令牌。
3. **装配层** 拥有：装哪些、按什么顺序；不拥有：任何实现。

接口（调用方要正确使用所需知道的一切）：

1. 位置是可注入的令牌：`@Slot({ key, kind, children })` 声明元数据；作用域由业务侧 `@SlotScope({ name })` 声明的适配器与装配的 scope 表决定（`zephyr-ui` 只出机制）；`inject(位置)` 拿到渲染面。
2. `inject(位置).render(owner, opts)`：父要渲染哪个子位置就注入哪个，owner 由位置类约束；运行时注册的组件 props = owner + 全局 seats + `inject` 返回值 + store 座位 + 注册处字典的 `t`。
3. 字符串入口只有一条：`slotByKey(key)`，供装配里「位置名只有运行期才知道」的路径；查不到抛错。
4. `Slots` 的运行期成员集不变（上游 `SlotRegistry` 的方法集）：版本、声明时序、scope 切换、error boundary、`own()` 回滚语义都不改。
5. 装配函数：`provideUi()`（slots + renderer + 两个适配面 + 挂载）、`provideLayout()`、`provideTheme()`、`provideLocale()`、`provideShortcuts()`、`provideContextMenus()`、`provideFileDrag()`、`provideUiResponsive()`、`provideSidebarRight()`；每个都幂等、可被 `configure` / `without` 处理。

声明式座位（`@Seat`，zephyr 的写法：装饰器 + 类 + 字段注入）：

1. **注入**：`@Seat()` 标在 `SlotSeat<typeof 位置>` 的子类上，实现 `renderSeat(owner, seats)`；依赖用字段注入（`inject(Token)`），父要渲染子位置就 `inject(子位置)`。owner 由位置类约束，写错是编译期错误。
2. **替换**：`@Seat(position, { priority })` 用上游的影子机制（同格内越小越先），`replaces` 只声明「我替的是哪个默认实现」，供诊断与 `just audit` 判「被替换的座位真的在场」；「关掉一个座位」仍由装配面的 `without(...)` 表达。
3. **撤销**：座位注册的 disposer 由基类经 `own()` 记账，行卸载即消失；同一行重挂不会再撞 `already registered`。
4. **与 `@Slot` 的关系**：`@Seat` 取代 `@Slot({ register: [{ at, component }] })` 那条路径；`@Slot` 剩下的 `scope` / `locale` / `root` 归装配层的 `provideUi()`，不再散在行上。
   转换层（我们的词汇 ↔ 上游，与 `RemoteGroup` 同一套做法）：

5. **公开面只有我们的词**：位置 `Position`、注册项 `SlotEntry`、声明 `SlotDeclared`、条目身份 `SlotEntryKeys`、渲染座位 `SlotRender`；上游的 `StoredEntry` / `SlotSpec` / `SlotEntryDef` / `KindOptions` 不出现在 `slot.ts`。
6. **两个方向各一个翻译点**：注册时把 `RegisterOptions`（业务面 / 字典 / store / 条目身份）翻成上游 `register` 的参数；读数时把上游的 `entries` / `spec` 翻成 `SlotEntry` / `SlotDeclared`（`active` 由适配层按影子规则算，上游那条「同格取最低优先级」只在它对）。
7. **不 1:1 照搬上游方法集**：上游按「键 + 擦除形状」给 API，我们按「位置 + owner + 业务面」给；两个面之间是翻译，不是改名。判据：`rg -n 'StoredEntry|SlotSpec|SlotEntryDef' packages/zephyr/zephyr-ui/src/client/slots/slot.ts` 零命中。
   渲染链（每一次渲染要经过的五跳，缺一跳就没有实例）：

8. **定义**：生成物给 `Position<P, K>`；父位置给 `Owners` 表与 `SlotRender<Owners>`。
9. **注册**：`register(position, Component, { store, inject, locale })` 转成上游 `register({ name: position.key, children, store, inject, locale }, Component)`。
10. **装配**：`provideUi()` 装 `SlotsDefault`（上游 `SlotRegistry` 接管）+ 两个适配面 + `SlotRendererInstaller`（`install(createSlotRenderer())`）。
11. **渲染**：父的 `props.renderSlot(child, owner, opts)` 落到上游 `<SlotOutlet>`；渲染器按作用域绑定组装 `{...kit} {...standard} {...injected} {...ownerProps}`（`kit` 含 `renderSlot` / `useStore` / `actions` / `t`），我们只收窄这一跳的类型。
12. **实例与撤销**：每次渲染一个组件实例；装配级视图实例经 inject face 的 props 传入；注册返回的 disposer 由 `own()` 记账，装配卸载时逆序跑。

相对 ui-sdk 的 `definePrimitive` / `createParts` / `usePart`，我们只缺三样，且都是**不做**：`present`（显隐由注册表条目与 `fallback` 决定）、`bind` / `asleep` / `connect`（渲染器不碰元素，组件自己的 ref 与 effect 负责）、`createParts`（注册项本身就是组件，不需要工厂）。
契约变更：

1. UI 令牌契约（`slots` / `layout` / `theme` / `locale` / `shortcuts` / `contextMenus` / `fileDrag` / `uiResponsive` / `sidebarRight*` / `uiRenderer` / `configForms` / `settingsSchema`）的 owner 由 `@morlay/zephyr-app` 改成 `@morlay/zephyr-ui`；谁必须跟着改：所有 `@morlay/zephyr-app/contract` 的 UI 面引用与 `apps/*` 的装配清单。
2. `zephyr-ui` 的出口：`.`（组件与机制）、`./client`（同一份浏览器面）、`./testing`；装配函数从 `.` 出。

## 四、行为与边界

1. 装配后同一次装配只有一份 `slots`；两次装配的视图实例互不覆盖。
2. 注册写错键名或 `kind` 与声明不符是编译期红，不再是「位置空着」。
3. 上游组件（`ui-layout` 的 `AppFrame`、`ui-sidebar` 等）拿到的 `renderSlot` 与标准 props 形状不变——类型面自建不改变运行期契约。
4. 装配顺序仍由 `inject` 拓扑与清单位置决定；`provideUi()` 必须排在消费者之前。
5. 卸载：服务随装配根的 fiber 撤销；注册经 `own()` 回滚的语义不变。

## 五、验收判据

1. 依赖方向不再成环：`rg -n 'from "@morlay/zephyr-app' packages/zephyr/zephyr-ui/src` 零命中，且 `just audit` 的层方向绿。
2. 机制确实只住一处：`rg -n 'class Slots|installScope|createSlotRenderer' packages/zephyr/zephyr-app/src` 零命中。
3. 键名校验有牙：`pnpm exec vitest run packages/zephyr/zephyr-ui` 的 `slot-key.spec`（`@ts-expect-error` 钉住未知键）。
4. 装配起得来：`pnpm exec vitest run apps/zephyr-custom`（两份清单各 boot 两次、能干净卸载）。
5. 没有接口合并：`just lint` 的 `zephyr-types/no-module-augmentation` 绿；反证是把仓内那四类写法还原一份，规则要红。

## 六、取舍

1. **只迁 slots 与 renderer**：否——`layout` / `theme` 这些 UI 装配仍留在 `zephyr-app`，与「ui 层不设计 ui/ux」只达一半。
2. **契约留在 `zephyr-app`**：否——UI 包的契约住在 client 能力包里，`ui` 目录一删就没人 provide 那些令牌。
3. **写成 `dsh.client` 独立行**：否——本仓装配不经过 Loader，行字段没有消费者。
4. **保留旧出口做过渡**：否——同一能力两个 import 路径，判据与文档都要写两遍。
5. **`zephyr-ui` 自建手写契约**：否——违反框架层红线「契约面必须是生成物」。
6. **零消费者的件先留着**：否——它们要么在分层时被改两遍，要么挡住「这一件到底谁在用」的判断。

## 七、不做与已知债

1. **业务座位不下沉**：`rightbar` / `session` 这类座位仍归业务包，`zephyr-ui` 只出通用机制与控件。
2. **上游组件不 fork**：`ui-layout` / `ui-sidebar` 的渲染体继续由上游行给，我们只接令牌。
3. **本轮不覆盖的插槽键**：生成批次之外的包缺席时，注册它们会是编译期红；扩批次只改分域表与命令。
4. **`zephyr-ui` 那份 ADR 的前提要随实现改写**：它把「装配面只有一份（`schema-form`）」当作内联的理由，而 `schema-form` 在删除清单里；实现第一片时把那条理由改成「组件多副本 + 服务由装配根提供一次」。定位：[本包是库不是装配行](../../zephyr-ui/.agents/adrs/20261001-暂时内联而不是装配行.md)。

## 八、开放问题

1. **标准 props 与字典命名空间的自建表形态**：`t` 座位的字典键与 `useSessions` 这类标准 hook 也要有本仓的表；由 `zephyr-ui` 分层设计在实现第一片时定。
2. **`zephyr-ui` 的构建面**：同时出组件与装配函数后，`devkit build` 的入口聚合要不要拆 `server` / `client` 两面；实现第一片时按 `just build` 的产物判。
