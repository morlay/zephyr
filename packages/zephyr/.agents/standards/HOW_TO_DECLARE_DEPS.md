# 依赖必须显式声明（禁止按名字读服务）

面向写业务包的人。写法总则见[装配：怎么写](../../zephyr/.agents/standards/HOW_TO_WRITE.md)；这条规则管的是**框架层自己的代码**，上层包里的每一处由各域按同一判据处理。

**任何业务代码都不许按名字读服务**：`ctx.get("name")` / `ctx.reflect.get("name")` / `ctx.reflect.provide("name", v)` 都属于 cordis 老写法——
名字是字符串、没有类型、拼错要到运行期才发现，读回来只能是 `any`/`unknown`，调用方只能 `as unknown as` 收窄。

依赖关系只有一种表达：**显式声明**——本行 `inject(Token)` / `inject.optional(Token)`；清单条目 `{ provide: Token, useValue }`；
scope 上的依赖和 agent scope 一样做额外声明（`@AgentScoped()` 那种形态），不靠运行期按名字取。

遇到「必须按调用方 ctx 读」的诉求，先问三个问题：能不能显式声明？这个双向依赖能不能拆成单向（后初始化的一方把钩子注册到先初始化的一方）？
上游那句「按调用方 ctx」能不能换成我们声明的 scope 令牌？

## 例外清单（封闭）

新增一处要先按下文判据判一遍，判成「改不动」才写进来，并带上理由。

1. `zephyr/src/bootstrap.ts` 的 `adoptNamedServices`——「名字 → 令牌」的采纳本身，就是这条规则的反面。
2. `zephyr/src/compat/from-cordis.ts` 的适配桥——deps 的读面替换与上游 `provide` 的记录。
3. `zephyr/src/bootstrap.ts` 的 `mountRow`——**单行装配**（per-agent / 工具侧现装一行）没有令牌表，依赖从装它的那个 ctx 按 `tokenMetaOf(provider).name` 读；名字来自同一个 home，不是手写字符串。
4. `configurable-sandbox/src/runtime-contexts.service.ts`（`serviceNamedOf(current.ctx, "approval")`）——**别人的 scope**：`current.ctx` 是上游 agent 的 ctx，它的 `approval` 由上游在 agent 装配期发布；我们的令牌绑不到别人的 ctx。没有用例。
5. `zephyr-dev/src/internal/server-hmr.ts`（`this.rowCtx?.get("zephyr-mux-server", false)`）——**两段 apply**：`devProviders()` 叠在应用清单之前，wire 载体在应用清单里，跨 apply 求值只会拿到 `undefined` 且不再更新。判据 `server-hmr.spec.ts`「有在途调用时等着，空了才换树」。
6. `zephyr-dev/src/http/serve.service.ts`（`ctx.get("zephyr-connection", false)`）——同属晚绑定，且读的是 **host 侧才有的** `authorizeIndex`，它不在浏览器侧连接面契约里。没有用例。
7. `zephyr-app/src/ui/remote.service.ts`（`this.rowCtx?.get("zephyr-client-scope-resolver", false)`）——**三元环**：`RemoteDefault` → `ClientScopeResolver` → `SessionControllerDefault` → `RemoteDefault`，写成 `inject` 环上的 fiber 永远 pending。判据 `ui/__tests__/answer-wait.spec.ts`。
8. `zephyr-app/src/ui/connection.service.ts`（`ctx.get("connection", false)` 之后才 `ctx.provide`）——**发布前的占位检查**：`connection` 是上游按名字严格读的协议名，混合装配里宿主面先在时让位，否则重复注册直接抛。没有用例。
9. `zephyr-ui/src/client/schema-form/hints.ts` 与 `index.ts`（`ctx[rootContextKey].reflect.get(SERVICE_NAME, false)`）——**运行期自注册服务的存在性探测**：本包是内联库、不是装配行，提示面由它在 `apply` 里发布，清单里没有以它为令牌的条目。判据 `hints-injection.spec.ts`。
10. `zephyr-app/src/testing/upstream-remote.ts`（`ctx.get("remote")`）——**测试面读上游装载面**：`remote` 是上游按名字发布的服务，本仓没有它的行（`inject` 需要清单里有提供者）。只出现在 `./testing`。

## `reflect.provide` 的例外（只有一种）

它只适用于「**我们发 → 上游按名字读**」的对接：名字由**上游协议的拼法函数**给出（`storageBackendServiceKey(RDB_STORAGE_BACKEND)` 这种），我们没有别的选择。
其余「发布服务」都走令牌：清单里的 `{ provide: Token, useValue }`、`@Injectable()` 的 Provider 类、或多值 `provide([...])`。

## `inject` 定「怎么读」，「谁先」看清单里有没有以它为令牌的行

`orderByDependencies` 只按令牌找行（`src/bootstrap.ts` 的 `byToken`），于是同一个 `inject(Token)` 有两种顺序语义：

- **有一行以它为令牌**——`{ provide: Token, … }` 条目、`@Injectable()` 的实现类行、`fromCordis(契约, 上游)` 的适配行（令牌就是契约）——依赖边成立，拓扑排序把提供方排在消费者之前，**清单里怎么写都行**。
- **值令牌没有行**——`InjectionToken`，或抽象面由某个上游行在 `onInit` 里按名字发布、清单里没有以它为令牌的条目——**没有依赖边**，`inject(Token)` 只是把读法换成类型面，**顺序仍靠清单行序**；消费者排在发布方之前，装配期报「没有提供者：<名字>」。
  例：`sidebarRightTabs`（值令牌，由 `provideSessionShellSlots()` 那行 `mount` 时发布，所以发布方排在消费行之前是前提）与 `fileDrag`（类令牌 `FileDragDefault`，清单里就是一行，排哪都行）。
- 另有一条同源的限制：**晚于装配期**发布的 `reflect.provide` 不被采纳（两次扫描之后才发布的名字，`inject(Token)` 拿不到）——要晚发布就得给它令牌 / DSL 形态。

## 判据

```sh
grep -rnE 'serviceOf|\.get\("[a-zA-Z]|reflect\.get\(' packages/zephyr --include='*.ts' --include='*.tsx' \
  --exclude-dir=dist --exclude-dir=node_modules | grep -v __tests__ | grep -vE 'zephyr/zephyr/src/(bootstrap|compat)'
```

**期望命中只落在上面例外清单里的调用点**（含注释里的同形写法）。新出现的行一律按「改不动的才进清单」判，别直接加进来；
`--exclude-dir=dist` 是必需的（产物里有同形代码，不排除就永远假红）。判据里的正则一律用 `-E`：用 BRE 写时 `|` 是字面量，那样恒 0 命中（假绿）。
框架面**没有** `serviceOf` 这个 API，别照旧写法再引一个。
