# 怎么测

判据住在被测包，写法只有这一份。命令与证据矩阵见[如何验证](./HOW_TO_VERIFY.md)；浏览器半的落点与接线见[界面模块](./UI_MODULE.md)。

## 落点与分层

- **位置**：`packages/<family>/<pkg>/src/__tests__/`；浏览器半的用例住 ui 面各目录的 `__tests__/`。
  **判据只下沉到能力层与扩展包**：`apps/*` 里没有必须绿的用例，那里的 spec 是自检（不是门禁）。
- **环境由文件名声明**（[收集规则](../../vitest.config.ts) 的四个 project，互不重叠）：`.spec.ts` → node、`.spec.isolate.ts` → node +
  `forks`、`.spec.dom.ts` / `.spec.dom.tsx` → happy-dom；带 `.isolate` 的走进程隔离。**不写 `// @vitest-environment` 文件头**，
  也不靠目录或裸 `.tsx` 推断。`.isolate` 是诊断标签，只给真端口 / 真 sqlite 文件锁 / 真子进程，文件头写清为什么。
- **单测等待上限 3s**（`testTimeout: 3000`，同上）：要更长预算的用例显式给 `{ timeout }`——那是承认成本，不是放宽断言。
- **用例的临时目录落 `.tmp/<project>/`**（worker 里 `TMPDIR` 指过去），装配的卸载登记到 `appEnv.onCleanup`，
  否则会在目录被删之后又写回。`.scratch/` 是另一回事：那里放人工的票据与探针。

## 夹具与入口

- **严禁 vitest 的钩子**：`beforeAll` / `afterAll` / `beforeEach` / `afterEach` 一律不许出现在 spec 里，也不许模块级可变状态
  （`let root`、`const apps = []`）。环境准备与清理一律做成 fixture：
  1. 每个测试都要的 → 包级 `test` 上 `test.extend` 一个 `{ auto: true }` 的 fixture（`cleanup`、`vi.unstubAllEnvs`、关 server），
     **import 哪份 `test` 就带哪份清理**，从 import 行读得出来；
  2. 每个测试配置不同的 → 普通 fixture，spec 签名里 `async ({ appEnv }) =>` 显式取；
  3. 文件级共享装配 → 测试内 `await bootTwoSided(...)`（自动 `dispose`），不再 `beforeAll` 起一次。
- **ui 面的 `setupFiles` 只补 happy-dom 的环境缺口**（`document.compatMode`）；业务清理仍归 fixture，不放 `setupFiles`。
- **测试入口只有一个**：spec 从 `@morlay/zephyr/testing`（或包级扩展的那份 `test`）取 `describe` / `test` / `expect`；
  `vi` / `onTestFinished` 这类 vitest 工具仍从 `vitest` 取，断言与用例入口不直接 import。
- **辅助只有两种形态**：fixture（`appEnv` 指向临时目录的 `AppEnv` 替身、包级 auto fixture）与装配函数
  （`bootTwoSided`、`clientWithTransport`、`hostInvokerOf`、`LocalRemote`）。跨包复用的替身跟着域走，不造第二份。
- **测试描述行为，不描述实现**：只经公开使用面断言（包出口 + 契约令牌）；越过接口去测说明接口形状不对。

## 判据有没有牙

- **改口径必须同时改固化旧口径的判据**：口径一动，先 `rg` 旧口径的字面量（`{ ok: true`、`RemoteResultWire`、旧形参名），
  有命中就是漏改的判据；否则测试会替 bug 背书。删改断言要写清它固化的是哪个旧口径、为什么不再成立。
- **每条判据要说清它咬住哪个错误**：把改动静默注掉（mutation），看**哪条红、哪条仍绿**——仍绿的只覆盖正常路径。
  交付时贴「判据 × 错误」表，而不是只写「新增 N 条判据」。
- **反向验证**：临时改回旧姿态 → 红在**正确的那条断言**上 → 还原 → 再绿。红在「跑不起来」不算。纪律：临时改动带唯一标记
  `TEMP-REVERSE-CHECK`（别用裸 `TEMP`）、还原后 `rg -n 'TEMP-REVERSE-CHECK' packages apps` 必须为 0、改了什么写进提交信息。
- **结论级判据必须带对照组**：两个方向都要，且对照组与被测组只差那一个变量——同一次装配里换输入，不要换装配。
- **判据的装配必须包含出问题的那一层**：用 fake 替换掉被测层，测试就只证明 fake 的行为。问一句「这层如果坏了，我会红吗」。
  **跨域改动的最小验证集 = 改动包 + 每个消费方包的套件**；写不出消费方列表，说明这次改动的边界还没想清楚。
- **剥包装后必须补运行期判据**：失败路径断言抛异常 + `expect(result).not.toHaveProperty("ok")`——只断言返回值抓不到双包。
- **契约面不允许两种形态并存**（`T | Wrapped<T>`）：消费方被迫运行时判别，类型层不再保护任何一侧。要么裸值、要么包装。
- **判据只能排除「明显不是」，不能确认「是」**：`typeof` / `instanceof` 用来排除，不用来确认——代理、`abstract` 契约类、
  可调用对象都会骗过它们。先问「这个值真正要提供的能力是什么」，判据落在那上面；拿不准时抛错，不静默降级。
- **弱证据不能替代强判据**：「`rg` 零命中」不是「没有消费方」（上游内部调用链靠类型与运行时连接，静态文本搜不到）；
  「`implements` 通过」不是「对齐了」（形参逆变，放宽永远合法——wire 面要形参与返回**双向**可赋值）；「那个符号没导出」不是
  「那个能力没有入口」（查那个行为的**官方写入口**与该符号的调用方）。三条都是同一类错：用更容易过的东西冒充判据。
- **等条件，不等时间**：用 `vi.waitFor(条件, { timeout })`，不写 `setTimeout` 轮询；唯一允许的定时器是 `dispose` 的兜底。

## mock 的边界

**该层用真实现，只 mock 它外面的 I/O。**外部 I/O 可以替（网络帧、文件系统、时钟、付费端点）；内部协议不许替
（上游组件入参、渲染器契约、scope 适配器语义、组件的 hook context）——每漏一个隐含要求就换一种崩法。

- **禁止「实现整个契约的替身」**：`class FakeX implements X` / `class FakeX extends X` 替的是被测方自己，被测语义一次都不会执行。
  判据：被测契约的语义（分派 / 包装 / 生命周期）在测试里有没有真的跑过。自查 `rg -n "class Fake\w+ (implements|extends)"`。
- **白名单只留真正的外部 I/O**：socket 层、exec 外部进程、数据根/`AppEnv`；框架契约（`Locale`）与本域契约（会话控制器）一律不许。
- **两个判定词**：内存实现（逐成员给出等价行为、只换存储，命名 `*InMemory`）可以留；扩展点实例（`@Injectable({ multi: true })`
  的注册方实现）可以留；短路（`list()` 硬编码、`get` 恒空、空操作）必须改。**`Fake*` 只留给边界外的一次性替身。**
- **mock 的合法理由只有两类**：代价巨大（真钱 / 真时间 / 真副作用）；测试环境真的做不了（浏览器原生 view、GPU、真实用户输入）。
  「能做但嫌麻烦」不是理由。

## 环境不一致本身就是 bug 来源

**发现「测试里要特殊处理才能过」，先问「产品里怎么处理的」。**「测试里怎么绕」是规避，「让测试环境对齐产品」是修——优先后者；
绕不过去时，把「为什么不一致」写进注释。产品里有、测试里没有的能力（storage shim、真宿主栈、真 socket），优先在测试里也装上，
它顺带就是那个能力的判据。确认无法对齐时（浏览器原生 view、GPU），在夹具注释里写清缺的是哪个 API、产品里由谁提供。
