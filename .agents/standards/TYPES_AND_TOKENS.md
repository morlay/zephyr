# 类型与令牌

类型面与依赖注入的写法。类型检查由 `just lint` 承担（`typeAware` + `typeCheck`），本仓没有独立的 `tsc` 步骤；
包的清单与出口见[包的清单与出口](./PACKAGE_EXPORTS.md)。

## 类型

- **类型口径只来自根[类型口径配置](../../tsconfig.json)**：`strict`、`noUncheckedIndexedAccess`、
  `exactOptionalPropertyTypes`、`emitDeclarationOnly`（`outDir` 是 `target/dts`）；各包不再各带 base config。
- **另有两份非口径的 tsconfig**，新增第三份要在文件头写清用途：[包内自检那一份](../../devpackages/typert-generator/tsconfig.json)、
  [zephyr-dev 的 federation 解析用 tsconfig](../../packages/zephyr/zephyr-dev/federation.resolve.tsconfig.json)（rolldown 的模块解析输入，不是编译）。
- **声明树是产物，不进 git**：由[声明树的生成器](../../devpackages/dts-prepare/src/dts.ts) 的 `ensureWorkspaceDts` 生成，是
  [typert-generator](../../devpackages/typert-generator/src/index.ts) 的输入；各包 `dist/*.d.mts` 由 `devkit build` 从这棵树按入口聚合。
- **外部 API 的形状以 d.ts 为准**：Electron / DOM / node 的事件与回调参数先去 d.ts 读一眼再写注解——注解是我们写的、
  运行时是别人给的，不一致时编译器不说话。判据：注解里出现 d.ts 里没有的字段就是 bug。
- **装配入口不许用 `as never` 传 `ctx`**：`ProvidersCoverage` 的「清单是否自足」会从编译期消失，缺行只以运行期
  `undefined` 出现。确有必要时在同一行上方写清「上游类型与运行期形状不同」+ 一条运行期判据。
- **跨边界 id 用 branded 类型**，不做裸 `string`；跨包契约由契约包显式导出。
- **`import type {} from "<上游包>"` 只用于把上游的 `declare module` 扩展带进 program**，且在同一行上方写明；
  面类型优先具名导入，上游没导出时才用 `Context["<服务名>"]`。
- **不往别人的接口里合并成员**：禁止 `declare module "<非通配模块>"`——合并进去的成员在被合并的那一份里看不见，
  上游加 / 删成员时它不会红。判据：`zephyr-types/no-module-augmentation`（`just lint`，全仓 `packages/**` 与 `apps/**`，
  测试不留豁免：cordis 事件表也一样）。例外只有**通配模块声明**（`declare module "*.css"` / `"*.module.css"`）：那声明的是一类文件的形状。

## 令牌与依赖注入

- **有实现类的服务就用契约类当令牌**：`@Injectable() abstract class`，名字是类名的连字符化形（同时是 cordis 服务名与
  dsh 行 id，见[令牌与名字的定义](../../packages/zephyr/zephyr/src/token.ts)）。
- **不自己 `new InjectionToken`**：即使「没有实现类、由上游行在 mount 期按名字发布」，令牌也用 `@Injectable({ name })`
  抽象类（`name` 显式对齐上游服务名）。判据：`git grep -n 'new InjectionToken' -- 'packages/*/*/src/**/*.ts'` 为 0。
  理由：实现只能 `extends` 契约 → 编译期有约束；成员逐个声明，配 `AssertCovered<上游面, 契约>` 做完整性守卫；`fromCordis` 直接可用。
- **依赖写成字段注入**：`inject(Token)` / `inject.optional()` / `inject.all()`；不写 `static inject` 数组、不按字符串取服务。
  装配语法（`provide` / `without` / `configure` / `fromCordis` / `toCordis`）的唯一 home 是
  [框架层的装配语法](../../packages/zephyr/zephyr/.agents/standards/HOW_TO_WRITE.md)。
- **按名字晚绑定只有一类例外，且必须先证明成环**：`rowCtx.get("<契约派生名>", false)`。三条判据缺一不可：
  1. 给出具体环——`A → B → A` 的每条边指名到文件（谁 `inject(谁)`），不是「感觉会成环」；
  2. 名字必须等于某个 `@Injectable()` 契约类的派生名（`rg` 能对上那个类）；
  3. 读到的面按契约接口收窄（`{ resolve?(id: string): T | undefined }`），不写 `unknown`。
- **`inject.optional` 只在「装配期必然就绪」时用**：它在装配期求值一次，读到 `undefined` 之后不再更新。
  服务可能挂在后一段清单、或可能被 `without` 剔除，就改成调用时读（`onInit(ctx)` 存 ctx + `ctx.get(name, false)`），
  并把「为什么是晚挂载」写进同文件注释。**判不出就用调用时读。**
  判据：`rg -n 'inject.optional' <包>/src` 的每一处都要能说出「它装配期为什么必然就绪」；说不出就改。
- **写上游名（alias）的前提是「上游那份与我们的面等价」**：`@Injectable({ name })` 同时管 adopt（宿主已有同名服务就用它）
  与 publish（让上游按驼峰名读到我们）。等价要有可执行的反例：把我们的 provider 从清单里拿掉再跑一遍，扩展仍能跑且行为不变。
- **发布线的装配清单要自足**：bundle / 应用的 `apply` 不许靠宿主提供它消费的服务。两种坏法分开看：解析不到（宿主缺这条，
  响亮）；解析到但不是我们的实现（静默用错，优先处理）。判据：同一份清单用 `bootstrapApplication({ providers })`（不传宿主 `ctx`）boot 一遍。
