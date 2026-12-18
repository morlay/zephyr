# zephyr 的公开接口（cordis plugin 的 DSL）

状态：已实现——运行期语义全归 cordis，本包只加强类型约束与装配前 / 编译期的依赖检查。
范围：`packages/zephyr/zephyr/`（`@morlay/zephyr`）对能力包暴露的三面出口：`.`（门面，两端共用）、`./compat`（上游适配）、`./testing`（测试面）。
非目标：领域能力、dsh 的 loader / patch / bundle 装配、客户端构建与渲染、进程与命令的生命周期。
关联：[如何写](../standards/HOW_TO_WRITE.md)、[如何验证](../standards/HOW_TO_VERIFY.md)、[术语](../GLOSSARY.md)、根 [ADR 插件与 dsh 运行时按同一版本线配套](../../../../../.agents/adrs/20260924-插件与dsh运行时按同一版本线配套.md)。

## 一、决定

1. **契约类就是令牌**：`@Injectable()` 登记元数据，名字 = 类名连字符化；`InjectionToken` 只装没有服务类型的纯值——cordis 的服务名由我们派生，不另维护名字表。
2. **注入只走字段**：`inject` / `inject.optional` / `inject.all`，返回类型带必需的 phantom 品牌——依赖在声明处可见，编译期能收集。
3. **装配顺序按 `inject` 声明拓扑排序**，清单顺序只作同层基准——适配行的契约面要到 `mount` 之后才有，顺序错了拿到空壳。
4. **装配清单是静态可读的值**：`provide(list, defaults?)` 返回 feature 函数；`configure` / `without` 是调用方的 feature。
5. **上游适配只做类型面桥接**：`fromCordis` 的 deps 在读取时替换、不注册进 cordis——上游私有细节不进我们的服务表。
6. **事件是 `EventEmitter` 的子类**，名字 / 参数表 / 返回值收在类里；七种分发语义全归 cordis——事件名拼错、参数不符要在编译期报出来。
7. **诊断与日志是普通契约**，默认条目由 `bootstrapApplication` 装入、可被清单替换——一切皆插件，不往 `App` 上加方法。
8. **依赖检查两半**：编译期 `ProvidersCoverage`（`__missingProviders`）+ 装配前 `assertResolvable`——装配错要在任何 `onInit` 之前暴露。

## 二、现状事实

1. 三个出口：`.` → `src/index.ts`；`./compat` → `src/compat/index.ts`；`./testing` → `src/testing/index.ts`，与 `package.json` 的 `exports` 逐一对应（构建走 devkit，包内没有 `tsdown.config.ts`）。
2. 元数据挂在类上（`token.ts` 的 `Symbol.for` 键），没有模块级名字表：「名字 → 令牌」由装配内核在装配期从这次装配的声明建立（`nameTokensOf`：清单条目装上的单值令牌 + 装配行字段上的注入占位），`adoptNamedServices` 与上游 `inject` 名字的翻译读它；只被 `app.get` 问到的令牌按令牌自己的名字去 store 采纳（`adoptByName`）。同一进程里两份 zephyr 读的是同一份类上的元数据。
3. 名字有两套：服务名 = 契约类名连字符（`SessionStore` → `session-store`）；行名 = 实现类名连字符（`SessionStoreDefault` → `session-store-default`，见 `rowNameOf`）。`@Injectable({ name })` 额外给一个上游别名，装配时按别名再发布一份。
4. 服务注册在 `bootstrapApplication` 里直接用 `ctx.reflect.provide`（派生名 + 别名）；适配行不自己注册，它的契约面来自上游。
5. 装配流水（`src/bootstrap.ts`）：逐条实例化并登记 → 建名字表（`nameTokensOf`）→ `assertResolvable` 预检 → 拓扑排序 → 逐行 `ctx.plugin` 里跑 `onInit` → `bindFace` 换契约面 → `adoptNamedServices` 按名字表采纳上游按名发布的服务。
6. 默认条目按缺省补：清单里没有 `Logger` / `Debugger` 时，`bootstrapApplication` 追加 `{ provide, useValue }`（`ctx.logger` 本体与 `DebuggerDefault`）。
7. `BootstrapOptions.timeoutMs` 只声明不消费：`src/bootstrap.ts` 里没有任何读取点。

## 三、模块边界与接口

装配流水（`src/bootstrap.ts`）：

```mermaid
flowchart TD
  A[清单条目] --> B[实例化并登记]
  B --> C[assertResolvable 预检]
  C --> D[按 inject 拓扑排序]
  D --> E[逐行 ctx.plugin 跑 onInit]
  E --> F[bindFace 换契约面]
  F --> G[adoptNamedServices 采纳上游按名发布的服务]
```

1. **令牌与注入**（`src/token.ts`）拥有类即令牌、名字派生、上游别名、注入占位与形态标记；不拥有服务的注册与解析（cordis store）与令牌的领域语义；不 import 任何域包。
2. **装配清单**（`src/provider.ts`）拥有条目形态（类 / `{provide}` / 值 / 工厂 / 带 `kProvider` 标记的 cordis 插件对象）、feature 变换、深合并规则；不拥有条目的执行顺序与插件生命周期。
3. **装配内核**（`src/bootstrap.ts`）拥有实例化、注入回填、拓扑排序、逐行 fiber、逆序卸载、诊断快照；不拥有 cordis 的服务名表与 fiber 语义、上游 `apply` 内部、dsh loader / patch。
4. **上游适配**（`src/compat/from-cordis.ts`）拥有三种形态（契约 + 上游 / 只有上游 / 只有契约）、默认 `onInit` 就是 `mount`、`mount`、依赖表（`{ deps }`：令牌 / `inject.optional` / `derivedDep` / 值，带点名字照字面写）、`mount` 第三参逃生口、deps 读取替换、配置三层合并；不拥有上游插件的生命周期语义与行 id（patch / 构建给）。
5. **插件条目**（`PluginProviderEntry`，`src/provider.ts`）拥有「清单里能放带 `kProvider` 标记的普通 cordis 插件对象」这一形态，`assertDslEntry` 据此放行；不拥有生产行入口工厂（本包没有 `toCordis()`）与行配置持久化。
6. **事件**（`src/event-emitter.ts`）拥有事件的类型面与七种分发调用；不拥有事件名表、监听者顺序与派发时机（cordis events）。
7. **诊断与日志**（`src/debugger.ts`、`src/logger.ts`）拥有 `DebugSnapshot` 形状、两个契约与默认实现；不拥有日志级别与落盘、诊断的呈现。
8. **编译期覆盖**（`src/coverage.ts`）拥有 `ProvidersCoverage`：从清单字面量收集必需令牌并比对；不拥有运行期校验（归 `assertResolvable`）。

接口：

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

1. 不变量：`inject` 的形态必须与令牌的 `multi` 一致（装配前校验）；`inject(Token)` 的必需性进入编译期检查，`optional` / `all` 不参与；`provide` 的返回类型保留清单字面量（feature 之后仍按原字面量算，属保守方向）。
2. 深度：删掉本包，每个能力包都得自己写一遍「名字派生 + 注入回填 + 生命周期 + 形态校验 + 编译期收集」——复杂度不会消失，只在 N 个包重复出现。

## 四、行为与边界

1. 正常：清单按依赖序逐行激活；`app.get(Token)` 按令牌元数据的 `token` 取实例，缺失即抛。
2. 错误：必需依赖缺提供者 → 预检阶段抛（任何 `onInit` 之前，报「谁需要哪个令牌」）；清单里出现裸 cordis 插件 → 抛；适配行 override 了 `onInit` 却没调 `mount` / `super.onInit` → `bindFace` 抛（基类默认 `onInit` 就是 `await this.mount(ctx)`；与「上游本来就不发布服务」区分）。
3. 生命周期：某行 `onInit` 抛错 → 应用不返回，已启动的行逆序卸载；`dispose()` 逆序跑 `onDispose`，此时依赖仍可读。
4. 顺序：同层沿用清单顺序；环依赖不报错（保持原序），因为上游按名字读服务的那条边框架看不见。
5. 并发：装配是串行的（逐行 `await` fiber）；`App` 本身不加锁，并发调用由各行的实现负责。
6. 事件：作装配行时是一行普通 Provider；作宿主字段时由填充阶段对每个 `EventEmitter` 字段调 `onInit(ctx)` 接线，未接线就调用会抛「在装配完成前被使用」。

## 五、验收判据

1. 契约 + 实现 + 消费者拿到同一实例：`assembly.spec.ts`「契约 + 实现 + 消费者：bootstrap 之后 inject 拿到同一个实例」。
2. 装配顺序由 `inject` 决定：`assembly.spec.ts`「清单顺序颠倒也不影响」。
3. `inject.optional` 也参与依赖序（消费者不会拿到适配行空壳）：`optional-inject-order.spec.ts`。
4. 缺必需依赖在任何 `onInit` 之前失败，且编译期就报（`@ts-expect-error`）：`assembly.spec.ts`「缺依赖：在任何 onInit 之前就失败，报出谁需要谁」。
5. 形态误用（`inject` 用在 multi、`inject.all` 用在单值）装配前报错：`assembly.spec.ts`「形态用错」。
6. `configure` 深合并（对象逐键、数组替换）、`without` 剔除：`assembly.spec.ts` 的两条同名用例。
7. 别名：派生名与 `@Injectable({ name })` 的别名读同一个实例，没写别名不凭空多发：`assembly.spec.ts` 的别名那组用例。
8. 卸载逆序、`onDispose` 时依赖仍可读：`assembly.spec.ts` 的两条同名用例。
9. 事件参数表逐事件独立、退订生效、未装配即报错、参数不符编译不过：`event-emitter.spec.ts`（5 条）。
10. 适配行：契约面来自上游、不写 `onInit`（基类默认 `mount`）与 `super.onInit` 两条、依赖表（令牌 / 可选 / 带点键 / `derivedDep` / 显式第三参优先）、deps 只替换读取、`Service` 子类要 `new`、override 了 `onInit` 却没 `mount` / `super.onInit` 装配期报错：`compat/__tests__/from-cordis.spec.ts`。
11. 清单只收 DSL 形态：裸 cordis 插件必须经 `fromCordis()` 包成 Provider——`assembly.spec.ts`「裸 cordis 插件不能直接进装配」。
12. 上游按名字发布的服务能按同名令牌取到、名字表由这次装配的声明建立（同名令牌只认清单里声明的那一个）：`assembly.spec.ts` 的「上游按名字发布的服务能按同名令牌取到」与「名字表由这次装配的声明建立」两条用例。

```sh
pnpm exec vitest run packages/zephyr/zephyr
```

## 六、取舍

1. 维护第二套服务名表——否掉：cordis store 是唯一注册表，本包只多一张「令牌 → 实例」的索引。
2. 造 ctx 代理——否掉：`onInit(ctx)` 拿到的就是 cordis 子 ctx。
3. 运行期反射发现提供关系——否掉：提供关系由清单静态决定。
4. 全量类型推导——否掉：`provide` 保留清单字面量，`without` 剔掉的条目在类型层仍算「提供过」，保守方向（漏报不误报）。
5. 写 `static inject` 数组——否掉：依赖只在字段上，注入形态才可被校验。
6. 事件用「字符串 + 模块增强」——否掉：名字与参数表收进类，编译期可查。

## 七、不做与已知债

1. 不解析 dsh 的 patch / loader 行、不做 profile 种子、不碰客户端构建。
2. 环依赖静默按原序装配，没有告警——有意的：框架看不到上游按名读的边，误报比漏报更贵。

## 八、开放问题

1. `BootstrapOptions.timeoutMs` 只声明不消费，而调用方（`zephyr-cli` 的 dev / preview / run）都在传值：要么实现超时，要么删掉这个字段。
2. 事件的两种形态都在用（进清单当行 / 当宿主字段），是否收敛成一种，未定。
