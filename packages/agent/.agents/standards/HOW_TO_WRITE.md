# 如何写（agent 能力层）

通用部分（接缝、分层、包出口、命名）在[根规范](../../../../.agents/standards/HOW_TO_WRITE.md)与
[浏览器半怎么写](../../../../.agents/standards/UI_MODULE.md)；这里只写 `packages/agent/*` 特有的约束。

## 装一条上游行：依赖表必须按上游**代码**核，不按 `static inject`

`fromCordis(契约, 上游插件, { deps })`（无契约形态 `fromCordis(上游插件, { deps })`）的依赖表声明交给上游的依赖：键是**上游服务名**（`sessions` / `sessionQuery` / `connection` …；带点的上游名照字面写，如 `"uiSession.sessionStatus": UiSessionStatus`），值是该服务的本地令牌（可选依赖写 `inject.optional(…)`，值变换 / 取属性写 `derivedDep(令牌, 取法)`——字段留面、交出去的是算出来的值，非令牌值原样交出）；派生字段名就是上游名，`mount(ctx, config)` 不收手写字面键 deps。`mount` 的第三参是**逃生口**：只给依赖表表达不了的**运行期值**（从行 ctx 按名取的面 / 控制器——依赖表在类声明处求值、读不到 ctx，如 `sidechat.provide.ts` 的 `conversation`、`model-controller.service.ts` 的 `faceNamed(ctx, …)`），那一行的注释写明为什么表表达不了。不给容器起别名。上游普遍会读没写进 `static inject` 的服务——`ctx.connection.fetch`、`ctx.invocation` 这类——**这类必须在依赖表里显式给**。

`static inject` 声明过的名字漏给由 `fromCordis` 的装配期预检报错；没声明过的不会——上游第一次读它时报 `Cannot read properties of undefined (reading 'fetch')`，失败点离装配点很远，还会被业务层包成另一个错误。装一条新行时按上游的**实现**核一遍依赖表，不只信 `static inject`。

实例与写法：`packages/agent/dsh-conversation/src/server/api-session.provide.ts` 的 `connection` 一格（注释写明上游在哪读它）。

**不写 `onInit`**：`fromCordis` 基类默认 `onInit(ctx)` 就是 `await this.mount(ctx)`（config 缺省 `this.rowConfig`）；只有要传 config、用 `mount` 第三参逃生口、或 `mount` 前后有额外动作（含 `const mounted = await this.mount(...)` 之后还有动作）时才 `override onInit`，且必须自己 `await this.mount(ctx)` 或 `await super.onInit(ctx)`——否则装配期报「契约面为空」。

## 行的两种形态：可以按「有没有第二个消费方」选

| 形态                         | 何时用                                         | 代价                                                   |
| ---------------------------- | ---------------------------------------------- | ------------------------------------------------------ |
| `fromCordis(契约, 上游插件)` | 标准形态：有消费方按能力注入                   | 契约要覆盖上游全部公开成员（否则上游读到 `undefined`） |
| `fromCordis(上游插件)`       | 只装一行、没人按能力注入它（令牌从插件名派生） | 跨包消费方失去「契约即令牌」的约束                     |

判据只有一条：**新增契约的唯一理由是「有消费方要按能力注入」或「有第二个实现要可替换」**。给单行包造空契约只是多一次跳转。

两种形态都可带依赖表（见上一节）：标准形态是 `fromCordis(契约, 上游插件, { deps })`，无契约形态是 `fromCordis(上游插件, { deps })`。

**本仓自己实现一项能力不是这里的形态**：这一层没有「上游没有、所以我们自己来」的入口。端口若确实是本仓实现，要能指出它在 `vendor/` 里的出处，否则它不属于这一层。

## 契约面是生成物：成员逐条投影上游

契约面（`src/contract/*.contract.ts`）由 `@local/contract-generator` 从上游的 `Context` 声明投影而来（`just audit` 的「契约 / 端点面只许生成物」判）：`abstract class` 逐条声明，成员类型直接取上游实例（`abstract x(): Upstream["x"]`）；生成物不逐份写 `AssertCoveredStrict` 守卫，上游改成员时重跑生成器补齐。手写物只在 `contract/_internal/`（由 `_internal/index.ts` 统一转出），本仓自造契约不许写守卫。上游同名符号的处置：

1. 本地端口优先占名字（`TokenMeter` 是本地端口，上游同名类只在 `./server` 面出）；
2. 上游与本地同名按文件分：`SandboxPolicy` 的本地契约类在 `dsh-sandbox/src/contract/sandbox-policy.contract.ts`（`@Injectable({ name: "sandboxPolicy" })` 的令牌），`Sandbox` 契约的签名从 `@deepseek-ai/dsh-sandbox/src/index.ts` 取上游那份接口类型；上游实现类 `SandboxPolicyService` 按 `SandboxPolicyServiceUpstream` 从包根转出；
3. 上游实现类只从宿主面出（有 `./server` 的包从 `./server`，没有的从包根），不进 `./contract`。

## 包内的面：按需开、按面放

| 面     | 路径                                 | 拥有                                                                                                 | 不拥有                             |
| ------ | ------------------------------------ | ---------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 包根   | `src/index.ts` + `<name>.service.ts` | 契约聚合、默认实现、`provideXxx()`（仅纯 root 包）、headless 装配（`dsh-agent` 的 `provideAgent()`） | wire 形状、装配清单、浏览器半      |
| 契约   | `src/contract/`                      | 进程内端口（注册表 / 目录 / 执行器 / 要的外部能力）；投影契约由生成器从上游面产出                    | RPC 形状                           |
| 端点   | `src/endpoint/`                      | wire 形状（组名 + 方法名 + 请求/响应类型）与品牌值铸造面                                             | 实现、装配、业务规则               |
| 宿主   | `src/server/`                        | 宿主实现（wire 注册、同进程端口实现、`provideXxx()`）                                                | 浏览器半                           |
| 浏览器 | `src/ui/`                            | 浏览器半（store / 位置 / 视图 / 远程面实现、`provideXxx()`）                                         | 宿主实现（不引包根）、领域能力本身 |
| 测试   | `src/testing/`                       | fixtures、契约套件（`run*Contract`）、最小装配 helper                                                | 生产实现与生产装配清单             |

1. **面按需开**：`src/<面>` 目录存在即开；`./testing` 只在有下游消费者（下游域的装配或替换实现）时开——空面就是空壳出口，多一条出口等于把同一份东西列两遍。
2. **装配函数的位置**：有面的包把装配放 `./server` / `./ui`；例外是 `dsh-agent` 包根出 headless 装配（测试因此能按层跑：headless → + server → + ui），纯 root 包在包根。
3. **计数口径**：数适配行只数类声明（`class X extends [wrapper(] fromCordis(...)`，跨行也算）；注释与装饰器基类工厂（`const Base = fromCordis(…)`）不算；单参形态是 `fromCordis(上游)`（没有契约令牌作第一参）。
4. **面之间的 import 越界**：`ui` 引包根会把 node-only 运行时拖进浏览器，`server` 引 `ui` 会把 React 拖进 Node——两条都是「装得上但跑不起来」，靠 `exports` 分隔（`just audit` 的面边界矩阵判）。

## 框架说明符定档与密钥纪律

- **定档**：`./contract` 与 `./endpoint` 面里 DSL 走 `@morlay/zephyr` 包根（两端共用）；适配行工厂 `fromCordis` / `kFace` 走 `@morlay/zephyr/compat`；契约面的对齐断言 `AssertTrue` 走 `@morlay/zephyr-app/ui`；`@RemoteGroup` / `@RemoteMethod` 走 `@morlay/zephyr-app/contract`；`src/ui` 不从框架宿主包根取东西；设置机制（`Setting` 等）从 `@morlay/zephyr-app` 取。
- **密钥不进行 config**：装配里的密钥只留凭据引用（如 `apiKeyEnv`），不写 `headers.Authorization` 这类头——行 config 的 `base` 会随 `settings/describe` 下发浏览器，脱敏只认 `role('secret')` 字段，手写密钥头拦不住。

## 业务 UI 不写样式（组合 zephyr-ui，布局细节写同目录 `*.css.ts`）

1. **先问组件 props**：布局与视觉一律从 `@morlay/zephyr-ui` 的原语里选——`Stack` / `Row` 的 `gap` / `pad` / `grow` / `fixed` / `wrap` / `justify` / `align` / `boxed`，`Text` 的 `size` / `tone` / `weight` / `mono` / `truncate` / `tabular`，`Button` / `IconButton` / `SeatButton` 的 `variant` / `size` / `tone`，`PageLayout` 的 `title` / `actions` / `status`。正例：`<Row gap={8} justify="between" align="center">`；反例：`<div style={{ display: "flex", gap: 8 }}>`。
2. **确需布局细节写同目录 `*.css.ts`**：vanilla-extract 的 `style()` 常量，`import { vars } from "@morlay/zephyr-ui/theme/tokens"`（`@morlay/zephyr-ui/theme` 的 `vars` 带 `theme.css.ts` 的全局主题求值，进 `.css.ts` 会被编进每个产物、重复注入——只取契约走 `./theme/tokens`）。颜色 / 字号 / 行高 / 字重 / 间距 / 圆角 / 阴影一律 `vars.*`（`vars.color.semantic.*`、`vars.space.*`、`vars.typography.*`、`vars.radius.*`、`vars.shadow.*`）；允许字面量同 zephyr-ui 口径：`0`、`0.5px` / `1px` 线宽、百分比、`auto`、`none`、`transparent`、`currentColor`、`inherit`、`calc(...)`、布局尺寸、`transform`、断点。
3. **禁止**：业务 `src/**` 的自研 `*.module.css` / 裸 `*.css`；`.tsx` 的 JSX `style=`（含 `style={常量}`）；源码（注释除外）的 `--dsw-*`；未登记在 `STYLE_VAR_ALLOW` 的 `--dsh-*`（`.css.ts` 一个都不许）。
4. **判据**：`just audit` 的「业务 UI 不写样式」（实现在[业务样式的判据](../../../../devpackages/devkit/src/audit/business-styles.ts)）：四条规则 `style-file` / `inline-style` / `upstream-var` / `bare-literal`；红时按提示改，不加白名单。
5. **审阅项（要靠判断的那部分）**：一个布局原语能表达却新写了 `*.css.ts`，先问「是不是缺一档 props」——缺档补在 zephyr-ui 的组件 / 原语里，不给业务各写一份；两个业务页面长得一样的东西上提回 `@morlay/zephyr-ui`。
