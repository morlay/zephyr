# zephyr 装配：怎么写

面向写能力包与适配行的人。框架内部的判据归 `src/__tests__/` 与 `src/compat/__tests__/`（见[如何验证](./HOW_TO_VERIFY.md)）；
接口定义见[zephyr 的公开接口](../designs/20261104-zephyr-dsl.md)。槽贡献见[槽贡献行怎么写](../../../zephyr-app/.agents/standards/HOW_TO_WRITE_SLOTS.md)，
按名字读与依赖顺序见[依赖必须显式声明](../../../.agents/standards/HOW_TO_DECLARE_DEPS.md)，
跨包边界的类型纪律见[类型纪律](../../../.agents/standards/TYPES_ON_BOUNDARIES.md)。

## 文件布局

能力包（`packages/<family>/<pkg>/src/`）按「契约 / 宿主 / 端点」分目录，一个类型一个文件：

```text
src/contract/<x>.contract.ts   契约：@Injectable() abstract class（令牌）
src/contract/events.ts         事件类（EventEmitter 的子类）
src/contract/index.ts          只转出本包契约
src/server/<x>.service.ts      实现：<X>Default（一个文件一个类型）
src/server/<domain>.provide.ts 域装配函数：provide([...]) → 域外只调 provideXxx()
src/endpoint/<组>.endpoint.ts  wire 契约（两端共用；按组名命名，见下）
src/index.ts                   包门面：只具名导出
```

- **契约与实现分开住**：契约是令牌，实现只出现在 `provide([...])` 的清单里。
- **RPC 端点这三种文件按组名命名**：`src/endpoint/<组>.endpoint.ts`（契约）/ `src/server/<组>.endpoint.server.ts`（宿主实现）/ `src/ui/<组>.endpoint.client.ts`（浏览器半）——`<组>` 是 `@RemoteGroup({ name })` 上那个串。类名照旧（`<X>Default`），变的只是文件名；不承载组的共享词汇（`session-id.ts` 这类）保留原名。判据在 [`devkit` 如何验证](../../../../../devpackages/devkit/.agents/standards/HOW_TO_VERIFY.md)的「端点三面的文件名」。
- **域装配函数是唯一装配面**：`export const provideXxx = provide([...])`，装配面只写 `...provideXxx(...features)`。
- **本包不按运行环境分面**：包根两端共用（cordis 在浏览器里是合法运行期），没有「浏览器专用」说明符；判据是包清单的 `exports` 与 `just audit` 的面边界，取舍见[包出口设计](../designs/20261113-包出口.md)。上层把宿主专属包根引进浏览器图的，修在上层，本包不加分面去绕。

## Provider

```ts
@Injectable()
class SessionStoreDefault extends SessionStore implements OnInit, OnDispose {
  private readonly sessions = inject(SessionController);

  onInit(ctx: Context): void {
    // 注册服务、挂行为都走 cordis 原生 ctx
  }

  onDispose(): void {}
}
```

- 依赖写成**字段注入**：`inject(Token)` / `inject.optional(Token)` / `inject.all(Token)`；只注入**契约**，实现类只出现在清单里。
- 配置类型从 `static Config` 或**构造参数**推导（`static Config` 优先）；两样都没有时是 `unknown`，`configure` 也就不接受任何字段。
- 多值令牌的实现类**再写一次 `@Injectable({ multi: true })`**：`multi` 不随继承自动带上，漏写会让第二个实现静默覆盖第一个。
- 生命周期承诺：`onInit` 抛错 → 应用不启动、已启动的行逆序卸载；`onDispose` 执行时依赖仍可读。
- `inject.optional(X)` 只在「装配里根本没有 X」时给 `undefined`；有提供者但未就绪与必填一样等。

## 适配行（`./compat`）

```ts
@Injectable()
class SessionStatsDefault extends fromCordis(SessionStatsPlugin) {
  private readonly projections = inject(SessionProjectionStore);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, { sessionProjections: this.projections });
  }
}
```

- `fromCordis(契约, 上游)` / `fromCordis(上游)` / `fromCordis(契约)` 三形态：契约面来自上游发布的服务；单参是上游时令牌从包名派生；单参是契约时是纯实现行。
- **令牌只有「继承契约」一条来源**：适配行 `extends fromCordis(契约, 上游)`，令牌就是契约。没有 `@Injectable({ token })` 这种手工指定；**令牌不能是上游类**（`fromCordis(UpstreamClass, UpstreamClass)` 会跑上游构造）；需要「每行一个令牌」时用**组合**借 `mount`，别继承后再改令牌。
- `mount(ctx, config?, deps?)` 的 **deps 只在读取时替换**，不注册进 cordis：上游把 ctx 交给 cordis 内部（`ctx.plugin(带 static inject 的类)`）时读的是 store，deps 不生效——那类依赖必须由清单里的行提供。
- **`onInit` 里必须 `mount`**：忘了的适配行在装配期就报错（契约面为空），不会把空壳漏给消费方。
- **本仓没有 `toCordis()` 工厂**：行装配一律走 `provideXxx()` / `mountRow`；清单里出现裸 cordis 插件直接报错，上游插件先用 `fromCordis()` 包成 Provider——判据 `assembly.spec.ts`「裸 cordis 插件不能直接进装配」。

## 令牌与事件

- **服务令牌写真实类型**：契约类就是令牌；`InjectionToken` 只用于没有服务类型的纯值配置。
- **多值令牌在声明处定**：契约 `@Injectable({ multi: true })`，注入端 `inject.all(Token)`。
- **上游别名**：上游按驼峰名严格读我们的服务时（`sessionPersistence` / `settings`），在契约上写 `@Injectable({ name: "sessionPersistence" })`，装配时按别名再发布一份。
- **事件是一个类，不是字符串**：`class SessionFlush extends EventEmitter<[SessionId]> { constructor() { super("session/flush"); } }`；参数表写进泛型（无参不写泛型），返回值用第二个泛型。名字拼错、参数不符都在编译期报出来。
- **事件挂在宿主上，字段名带 `$`**：`readonly flush$ = new SessionFlush()`；框架对每个 `EventEmitter` 字段调一次 `onInit(ctx)`，不需要额外接线。事件类不标 `@Injectable()`（要当装配行时它和普通 Provider 一样进清单）。
- **瀑布用 `onWaterfall`**：监听者比 `on` 多一个 `next`，用错方法编不过。
- **事件类放包的 `events.ts`，出口挂命名空间**：`export * as Events from "./events.ts"`。

## 边界

- **不引入全局共享状态**：运行上下文只由配置构造（`AppEnv` 这类值在装配入口显式给）；不在模块作用域存可变单例、不读进程级环境变量做隐式配置。
- **声明式边界**：业务包只写 `@Injectable()` + 字段注入 + `provide([...])` + `fromCordis`；命令式读取只允许出现在框架与聚合层的适配代码里（清单见[依赖必须显式声明](../../../.agents/standards/HOW_TO_DECLARE_DEPS.md)）。
- **装配错在启动前暴露**：令牌没有提供者时装配阶段就失败并报「谁需要谁」；编译期 `ProvidersCoverage` 再挡一次。
