# scoped 行的注入按行 ctx 绑定

状态：已实现——按 scope 的层里，注入到的按 ctx 绑定的服务是这一层的面；根行与普通服务的注入面不变。
上行：[zephyr 的公开接口](20261104-zephyr-dsl.md)
关联：[框架层](../../../.agents/designs/20261113-框架层.md) · [如何写](../standards/HOW_TO_WRITE.md) · [per-agent 装配的 scope 声明与分派](../../../../agent/.agents/designs/20261118-per-agent装配的scope分派.md)

## 背景与问题

按 scope 装配的行（装进某个 agent 的 `agentCtx`）注入到的服务，若是**按读它的 ctx 绑定**的那一类，
拿到的是它定义处（应用根）那份：`this.ctx` 是根 ctx，服务上的登记落在根层——同一个 scoped 行装进
第二个 scope 时撞名（`tool "…" is already registered (for a per-agent variant, register through that
agent's agent.ctx instead)`）。约束：根行的注入面行为不变；上游 `vendor/**` 只读；框架层不认识域。
范围：装配内核的注入填充（`src/bootstrap.ts`）。非目标：`@AgentScoped()` 的分类与装行（归能力层）；
cordis 的服务绑定语义。

## 现状事实

1. **两条装行路**：应用根的行经 `mountRows`（查根的令牌表）；带 scope 的行经 `ScopedRows.install`（从根拷一份
   令牌表再装这一层的行）。两条路共用 `mountInstance`。
2. **行 ctx 是子 ctx**：行装在 `parent.plugin({ name, apply })` 的子 ctx 上，再 `extend({ [kRowOwner]: parent })`。
3. **注入拿到的是原始值**：解析查令牌表（或单行装配时读装它的那个 ctx），值就是注册进去的那个对象。
4. **cordis 的服务按访问者 ctx 绑定**：`Service` 实例带 tracker 标记（`src/utils.ts` 的 `symbols.tracker`），
   经属性读拿到的面换成读它的那个 ctx（`getTraceable`）；`this.ctx` 因此是访问者的 ctx。
5. **上游按 `this.ctx` 判层**：`ToolsService.register` 取 `scopeOf(this.ctx)` 决定注册进哪一层
   （`vendor/deepseek-harness/packages/core/tools/src/index.ts`）。
6. **`ctx.get(名字, false)` 给的不是访问者的面**：`ReflectService.get` 用 reflect 自己的 ctx 包装；属性读
   （`ctx.tools`）要求该名字在这个 fiber 的 `inject` 里。公共口只有 `ctx.reflect.trace(值)`。

## 设计与边界

1. **一条判据**：按 scope 的层里，注入解析出来的值若**按访问者 ctx 绑定**，就用行 ctx 重新绑定
   （`ctx.reflect.trace(值)`）；根行与不按 ctx 绑定的服务原值不动。
2. **「按访问者 ctx 绑定」判据**：实例带 cordis 的 tracker 标记（`cordisTrackerKey`，经 `compat/cordis-symbols.ts`
   取）。不认识域，也不解释这个标记的含义。
3. **「这一层是不是按 scope 的层」由装行的调用方给**：应用根 `false`、`ScopedRows.install` 的层 `true`；
   单行装配（`mountRow`）按「传入 ctx 是不是它那棵树的根」判。框架自己不去猜 scope。
4. **注入填充在行 ctx 建好之后**：`mountInstance` 的 fiber `apply` 里，`bindEvents` 与 `onInit` 之前。
5. **上游只读**：只改装配内核与 compat 的符号读口；cordis 的服务绑定语义不动。

```mermaid
flowchart LR
  A[令牌表里的服务] -->|按 scope 的层| B{带 tracker 标记}
  B -->|是| C[ctx.reflect.trace 值<br/>这一层的面]
  B -->|否| D[原值]
  A -->|根行| D
```

## 接口与契约

1. **`inject` / `inject.optional` / `inject.all` 的签名不变**；变的是按 scope 的层里注入到的值的 ctx 绑定。
2. **`ScopedRows.install(scope, ctx)` 的语义**：这一层装的行，注入到的按 ctx 绑定的服务是这一层的面。
3. **不变量**：根行的注入值与原值同一个对象；普通服务（本仓 `@Injectable()` 的类）在两层里都是原值。

契约变更：无新签名；按 scope 的层里，按 ctx 绑定的服务注入值是这一层的面。

## 行为与边界

1. **正常**：`@AgentScoped()` 的行 `inject(Tools)` 拿到那个 agent 的工具面，`tools.register(...)` 落在这个 agent 的层。
2. **同一行装进两个 scope**：各自拿到各自那一层的面，互不冲突；卸载一层只撤这一层的登记。
3. **根行**：注入到的服务与原值同一个对象（行为与改动前逐字相同）。
4. **错误面**：缺提供者仍由 `fillRow` 当场报；报错文案与时机不变。

## 验收与验证

1. 按 scope 的层里，注入到按 ctx 绑定的服务的行，服务读自己的 ctx 时看到的是这一行的 ctx（登记落这一层）。
2. 根行注入到的同一个服务，读自己的 ctx 看到的是它定义处的根。
3. 同一行装进两层，两次拿到不同的面；根行的注入值与原值同一个对象。

## 取舍

1. **否掉「注入一律按行 ctx 重包」**：根行的对象身份会变，普通服务也被包成代理；判据只落在带 tracker 标记的
   服务与按 scope 的层上。
2. **否掉「用 `ctx.get(名字)` 重读」**：那条口给的是绑在定义处 ctx 的面（现状事实 6）。
3. **否掉「按 scope 的层改写令牌表」**：令牌表从根拷来、还被诊断与 `app.get` 读；按层改写会让同一令牌在
   不同层是不同值。
4. **否掉「在框架里认 scope 标记或域」**：scope 的含义归上层；框架只认 cordis 的 tracker 标记。

## 风险、已知限制与未决问题

1. **已知限制：按 ctx 绑定的服务被包一层代理**：用 `#private` 字段的服务在这层代理上会抛；上游服务用 TS
   `private`，不受影响。
2. **已知限制：宿主装到「自己就是根」的独立 ctx**：`mountRow` 把它按根行处理，注入面不变。
3. **未决**：无。
