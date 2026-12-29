# zephyr 的公开接口

状态：已实现——运行期语义全归 cordis，本包只加强类型约束与装配前 / 编译期的依赖检查。
上行：[框架层](../../../.agents/designs/20261113-框架层.md)
关联：[如何写](../standards/HOW_TO_WRITE.md) · [如何验证](../standards/HOW_TO_VERIFY.md) · [术语](../../../.agents/GLOSSARY.md) · 根 [ADR 插件与 dsh 运行时按同一版本线配套](../../../../../.agents/adrs/20260924-插件与dsh运行时按同一版本线配套.md)

## 背景与问题

cordis 的容器语义归上游，我们要的是强类型注入与装配前检查。约束：运行期语义全归上游 cordis，本包只加强类型约束与装配前 / 编译期的依赖检查。范围：`packages/zephyr/zephyr/`（`@morlay/zephyr`）对能力包暴露的三面出口：`.`（门面，两端共用）、`./compat`（上游适配）、`./testing`（测试面）。非目标：领域能力、dsh 的 loader / patch / bundle 装配、客户端构建与渲染、进程与命令的生命周期。

## 现状事实

1. **三个出口**：`.` → `src/index.ts`；`./compat` → `src/compat/index.ts`；`./testing` → `src/testing/index.ts`，与 `package.json` 的 `exports` 逐一对应（构建走 devkit，包内没有 `tsdown.config.ts`）。
2. **元数据挂在类上**（`token.ts` 的 `Symbol.for` 键），没有模块级名字表：「名字 → 令牌」由装配内核在装配期从这次装配的声明建立（`nameTokensOf`：清单条目装上的单值令牌 + 装配行字段上的注入占位），`adoptNamedServices` 与上游 `inject` 名字的翻译读它；只被 `app.get` 问到的令牌按令牌自己的名字去 store 采纳（`adoptByName`）。同一进程里两份 zephyr 读的是同一份类上的元数据。
3. **名字有两套**：服务名 = 契约类名连字符（`SessionStore` → `session-store`）；行名 = 实现类名连字符（`SessionStoreDefault` → `session-store-default`，见 `rowNameOf`）。`@Injectable({ name })` 额外给一个上游别名，装配时按别名再发布一份。
4. **服务注册**在 `bootstrapApplication` 里直接用 `ctx.reflect.provide`（派生名 + 别名）；适配行不自己注册，它的契约面来自上游。
5. **装配流水**（`src/bootstrap.ts`）：逐条实例化并登记 → 建名字表（`nameTokensOf`）→ `assertResolvable` 预检 → 拓扑排序 → 逐行 `ctx.plugin` 里跑 `onInit` → `bindFace` 换契约面 → `adoptNamedServices` 按名字表采纳上游按名发布的服务。
6. **默认条目按缺省补**：清单里没有 `Logger` / `Debugger` 时，`bootstrapApplication` 追加 `{ provide, useValue }`（`ctx.logger` 本体与 `DebuggerDefault`）。
7. **`BootstrapOptions.timeoutMs` 只声明不消费**：`src/bootstrap.ts` 里没有任何读取点。

## 设计与边界

1. **契约类就是令牌**：`@Injectable()` 登记元数据，名字 = 类名连字符化；`InjectionToken` 只装没有服务类型的纯值。理由：cordis 的服务名由我们派生，不另维护名字表。
2. **注入只走字段**：`inject` / `inject.optional` / `inject.all`，返回类型带必需的 phantom 品牌。理由：依赖在声明处可见，编译期能收集。
3. **装配顺序按 `inject` 声明拓扑排序**，清单顺序只作同层基准。理由：适配行的契约面要到 `mount` 之后才有，顺序错了拿到空壳。
4. **装配清单是静态可读的值**：`provide(list, defaults?)` 返回 feature 函数；`configure` / `without` 是调用方的 feature。理由：提供关系由清单静态决定，运行期不做反射发现。
5. **上游适配只做类型面桥接**：`fromCordis` 的 deps 在读取时替换、不注册进 cordis。理由：上游私有细节不进我们的服务表。
6. **事件是 `EventEmitter` 的子类**：名字 / 参数表 / 返回值收在类里；派发可以带**载体**——载体就是 cordis 的 thisArg，过滤监听者的是挂在它身上的 `[Context.filter]`（本层不认识载体的含义）。理由：事件名拼错、参数不符要在编译期报出来；七种分发语义与监听者的过滤全归 cordis。
7. **诊断与日志是普通契约**：默认条目由 `bootstrapApplication` 装入、可被清单替换。理由：一切皆插件，不往 `App` 上加方法。
8. **依赖检查两半**：编译期 `ProvidersCoverage`（`__missingProviders`）+ 装配前 `assertResolvable`。理由：装配错要在任何 `onInit` 之前暴露。

```mermaid
flowchart TD
 A[清单条目] --> B[实例化并登记]
 B --> C[assertResolvable 预检]
 C --> D[按 inject 拓扑排序]
 D --> E[逐行 ctx.plugin 跑 onInit]
 E --> F[bindFace 换契约面]
 F --> G[adoptNamedServices 采纳上游按名发布的服务]
```

1. **令牌与注入**（`src/token.ts`）拥有：类即令牌、名字派生、上游别名、注入占位与形态标记；不拥有：服务的注册与解析（cordis store）与令牌的领域语义；依赖方向：只 `→ cordis`，不 import 任何域包；接缝：`@Injectable()` / `new InjectionToken` 与 `inject` 三件。
2. **装配清单**（`src/provider.ts`）拥有：条目形态（类 / `{provide}` / 值 / 工厂 / 带 `kProvider` 标记的 cordis 插件对象）、feature 变换、深合并规则；不拥有：条目的执行顺序与插件生命周期；依赖方向：`→ token`；接缝：`provide(list, defaults?)` / `configure` / `without`。
3. **装配内核**（`src/bootstrap.ts`）拥有：实例化、注入回填、拓扑排序、逐行 fiber、逆序卸载、诊断快照；不拥有：cordis 的服务名表与 fiber 语义、上游 `apply` 内部、dsh loader / patch；依赖方向：`→ cordis` 的 `Context`（唯一运行期引用）；接缝：`bootstrapApplication` 与 `App`。
4. **上游适配**（`src/compat/from-cordis.ts`）拥有：三种形态（契约 + 上游 / 只有上游 / 只有契约）、默认 `onInit` 就是 `mount`、`mount`、依赖表、`mount` 第三参逃生口、deps 读取替换、配置三层合并；不拥有：上游插件的生命周期语义与行 id（patch / 构建给）；依赖方向：`→ token`、`→ cordis`；接缝：`fromCordis` 的四种调用形态与 `derivedDep`。
5. **插件条目**（`PluginProviderEntry`，`src/provider.ts`）拥有：「清单里能放带 `kProvider` 标记的普通 cordis 插件对象」这一形态，`assertDslEntry` 据此放行；不拥有：生产行入口工厂（本包没有 `toCordis()`）与行配置持久化；依赖方向：`→ provider`；接缝：`kProvider` 标记。
6. **事件**（`src/event-emitter.ts`）拥有：事件的类型面与七种分发调用；不拥有：事件名表、监听者顺序与派发时机（cordis events）；依赖方向：`→ cordis`；接缝：`EventEmitter` 子类。
7. **诊断与日志**（`src/debugger.ts`、`src/logger.ts`）拥有：`DebugSnapshot` 形状、两个契约与默认实现；不拥有：日志级别与落盘、诊断的呈现；依赖方向：`→ token`；接缝：`Logger` / `Debugger` 契约。
8. **编译期覆盖**（`src/coverage.ts`）拥有：`ProvidersCoverage`——从清单字面量收集必需令牌并比对；不拥有：运行期校验（归 `assertResolvable`）；依赖方向：`→ provider`；接缝：`__missingProviders`。

## 接口与契约

```ts
@Injectable(options?: { multi?: boolean; name?: string; scope?: symbol })
new InjectionToken<T>(name: string, options?: { multi?: boolean }): TokenClass<T>
inject<T>(token: TokenClass<T>): T & Required<T>
inject.optional<T>(token: TokenClass<T>): T | undefined
inject.all<T>(token: TokenClass<T>): T[]
provide<const L>(list: L, defaults?: readonly ProviderFeature[]): (...features: ProviderFeature[]) => L
configure(impl, patch: DeepPartial<ConfigOf<Impl>>): ProviderFeature
without(impl): ProviderFeature
bootstrapApplication<const L>({ providers: L, timeoutMs? } & ProvidersCoverage<L>): Promise<App>
// ./compat
fromCordis(contract, upstream, { deps }?) | fromCordis(upstream, { deps }?) | fromCordis(upstream) | fromCordis(contract)
derivedDep(token, derive): DerivedDep
```

1. **不变量**：`inject` 的形态必须与令牌的 `multi` 一致（装配前校验）；`inject(Token)` 的必需性进入编译期检查，`optional` / `all` 不参与；`provide` 的返回类型保留清单字面量（feature 之后仍按原字面量算，属保守方向）。
2. **事件的载体位**：`withScope(scope)` 存下的 `scope`（`object`）是五个派发方法的 thisArg；不设时这一位不传——cordis 把它当「没有 thisArg」，与不写逐字等价；`onInit(ctx)` 仍是单参。详见[事件的作用域派发](20261221-事件的作用域派发.md)。
3. **按 scope 的层里，注入到的按 ctx 绑定的服务是这一层的面**（根行与普通服务不变）：详见[scoped 行的注入按行 ctx 绑定](20261229-scoped行的注入按行ctx绑定.md)。

契约变更：`EventEmitter` 新增 `withScope(scope: object): this`；`onInit` 签名不变；无新增导出类型；按 scope 的层里，
按 ctx 绑定的服务注入值是这一层的面（[scoped 行的注入按行 ctx 绑定](20261229-scoped行的注入按行ctx绑定.md)）。

## 行为与边界

1. **正常**：清单按依赖序逐行激活；`app.get(Token)` 按令牌元数据的 `token` 取实例，缺失即抛。
2. **错误**：必需依赖缺提供者 → 预检阶段抛（任何 `onInit` 之前，报「谁需要哪个令牌」）；清单里出现裸 cordis 插件 → 抛；适配行 override 了 `onInit` 却没调 `mount` / `super.onInit` → `bindFace` 抛（基类默认 `onInit` 就是 `await this.mount(ctx)`；与「上游本来就不发布服务」区分）。
3. **生命周期**：某行 `onInit` 抛错 → 应用不返回，已启动的行逆序卸载；`dispose()` 逆序跑 `onDispose`，此时依赖仍可读。
4. **顺序**：同层沿用清单顺序；环依赖不报错（保持原序），因为上游按名字读服务的那条边框架看不见。
5. **并发**：装配是串行的（逐行 `await` fiber）；`App` 本身不加锁，并发调用由各行的实现负责。
6. **事件**：作装配行时是一行普通 Provider；作宿主字段时由填充阶段对每个 `EventEmitter` 字段调 `onInit(ctx)` 接线，未接线就调用会抛「在装配完成前被使用」。
7. **载体派发**：`withScope(carrier)` 存下的载体进五个派发方法的 thisArg 位——带 scope tag 的监听者只收载体匹配的事件，不带 tag 的照收；`this` 自带 cordis 过滤器的事件在 `onInit(ctx)` 后自动 `withScope(this)`；订阅的归属仍是订阅时那个 ctx 的 fiber，与载体无关。

## 验收与验证

1. 契约 + 实现 + 消费者拿到同一实例。
2. 装配顺序由 `inject` 决定。
3. `inject.optional` 也参与依赖序（消费者不会拿到适配行空壳）。
4. 缺必需依赖在任何 `onInit` 之前失败，且编译期就报得出来。
5. 形态误用（`inject` 用在 multi、`inject.all` 用在单值）装配前报错。
6. `configure` 深合并（对象逐键、数组替换）、`without` 剔除：同键覆盖、被剔除的条目不在清单里。
7. 别名：派生名与 `@Injectable({ name })` 的别名读同一个实例，没写别名不凭空多发。
8. 卸载逆序、`onDispose` 时依赖仍可读。
9. 事件参数表逐事件独立、退订生效、未装配即报错、参数不符编译不过。
10. 适配行：契约面来自上游、不写 `onInit`（基类默认 `mount`）与 `super.onInit` 两条、依赖表（令牌 / 可选 / 带点键 / `derivedDep` / 显式第三参优先）、deps 只替换读取、`Service` 子类要 `new`、override 了 `onInit` 却没 `mount` / `super.onInit` 装配期报错。
11. 清单只收 DSL 形态：裸 cordis 插件直接进清单即抛，要进清单先经 `fromCordis()` 包成 Provider。
12. 上游按名字发布的服务能按同名令牌取到；名字表由这次装配的声明建立（同名令牌只认清单里声明的那一个）。
13. 载体派发：带 scope tag 的监听者只收载体匹配的事件、不带 tag 的照收；无载体的旧用法读数不变；`this` 自带过滤器的事件在 `onInit` 后自动以自己为载体。
14. 按 scope 的层里，注入到按 ctx 绑定的服务的行看到的是这一行的 ctx（登记落这一层）；根行看到的是根；同一行装进两层各拿各的面。

## 取舍

1. **维护第二套服务名表**：否掉——cordis store 是唯一注册表，本包只多一张「令牌 → 实例」的索引。
2. **造 ctx 代理**：否掉——`onInit(ctx)` 拿到的就是 cordis 子 ctx。
3. **运行期反射发现提供关系**：否掉——提供关系由清单静态决定。
4. **全量类型推导**：否掉——`provide` 保留清单字面量，`without` 剔掉的条目在类型层仍算「提供过」，保守方向（漏报不误报）。
5. **写 `static inject` 数组**：否掉——依赖只在字段上，注入形态才可被校验。
6. **事件用「字符串 + 模块增强」**：否掉——名字与参数表收进类，编译期可查。
7. **给适配行的 `configure` 做类型面**（`ConfigOf` 读上游 `static Config` 的类型）：否掉——上游的 `Config` 是 zod schema 的**值**不是类型（`z<Config>`），本地复刻一份就是第二个 home；`ConfigOf` 对适配行落 `unknown`，配置错只在装配期由上游 schema 报。
8. **让各能力包各自实现名字派生、注入回填与生命周期**：否掉——复杂度不会消失，只在 N 个包重复出现。
9. **`scoped(carrier)` 的派发视图**：否掉——载体是事件实例自己的状态，`withScope(carrier)` 存下来、派发仍走事件自己的五个方法；再出一张视图就多一个类型、调用点要分两套（[事件的作用域派发](20261221-事件的作用域派发.md)）。
10. **给每个派发方法加可选载体参数**：否掉——那一位与 cordis 的 thisArg 位重复，还要在运行期按参数类型猜它是载体还是第一个参数。
11. **让事件类自己解 scope 概念（自带 tag 匹配）**：否掉——本层不认识域；过滤规则是挂在载体上的 `[Context.filter]`，归 cordis 与上层。

## 风险、已知限制与未决问题

1. **已知限制：环依赖静默按原序装配，没有告警**：有意的——框架看不到上游按名读的边，误报比漏报更贵。
2. **未决问题：`BootstrapOptions.timeoutMs` 只声明不消费**，而调用方（`zephyr-cli` 的 dev / preview / run）都在传值：要么实现超时，要么删掉这个字段；谁来定：本包 owner。
3. **未决问题：事件的两种形态都在用**（进清单当行 / 当宿主字段），是否收敛成一种；谁来定：本包 owner。
