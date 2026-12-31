# 如何验证

「验证过」= 有**最小充分**的证据并贴出真实输出。机械判据是 `just lint`（类型 + 规则）、`just audit`（结构性判据，规则清单见 devkit 的 `AUDIT_RULES`）、`just build`、`just test`——规则不复述；判据不够时补证据，不靠「应该没问题」。

```mermaid
flowchart TD
  A[改动落在哪] --> B["单包源码 → 该包 vitest"]
  A --> C["跨包契约 / 公共面 → 涉及包 + just test"]
  A --> D["面边界 / 依赖清单 / 文档 → just audit"]
  A --> E["构建 / 出口 / 产物 → just build"]
  A --> F["浏览器半 → 该包 ui 的 __tests__"]
  A --> G["装配清单 / 组装 → just custom build + 清单评审"]
  A --> H["类型与规则 → just lint"]
```

- 门禁 = 包级 vitest + `just audit` + `just lint` + `just build`；`apps/*` 不设测试门禁（判据下沉到能力层与扩展包）；日常验证不起真服务（回归用 `just custom build` 的产物与行为用例）。
- **格式**：`just fmt`（全仓 `oxfmt`）；提交前由入库的 `.githooks/pre-commit` 对暂存文件自动再跑一遍并重新暂存（`postinstall` 跑 `tool/git-hooks/install.mjs` 把 `core.hooksPath` 指到 `.githooks`），不进 `just lint` 门。
- 装配期错误（重复注册 / 缺提供者 / 顺序错）**不需要 boot 就能验**：静态算法与已有判据见 `just audit` 与 `mountBundleAlone`；算名字时跳过两类条目（多值令牌、`InjectionToken` 纯令牌——那是 `fromCordis` 适配行，服务由上游按名字发布）。

## 测试怎么写

- **落点**：`src/__tests__/`；ui 面住各目录 `__tests__/`。**环境由文件名声明**（`.spec.ts` node / `.spec.isolate.ts` forks / `.spec.dom.ts(x)` happy-dom），不写 `@vitest-environment`；`.isolate` 只给真端口 / 真锁 / 真子进程，文件头写为什么。
- **严禁 vitest 钩子**（`beforeAll` / `afterAll` / `beforeEach` / `afterEach`）与模块级可变状态：用 fixture（`test.extend`，清理走 `{ auto: true }`）；文件级共享装配用 `await bootTwoSided(...)`。入口只有 `@morlay/zephyr/testing` 的 `test` / `expect`，`vi` / `onTestFinished` 从 `vitest` 取。
- **测行为不测实现**：只经公开使用面断言；越过接口去测说明接口形状不对。
- **判据要有牙**：改口径先 `rg` 旧口径字面量（有命中就是漏改）；每条判据说清咬住哪个错误（mutation 看红/绿）；反向验证带 `TEMP-REVERSE-CHECK` 标记、还原后 `rg` 归零；结论级判据带对照组（只差一个变量）；装配必须包含出问题的那一层；跨域最小验证集 = 改动包 + 每个消费方包。
- **等条件不等时间**：用 `vi.waitFor(条件, { timeout })`，不写 `setTimeout` 轮询。
- **弱证据不算判据**：「`rg` 零命中」≠ 没有消费方；`implements` 通过 ≠ 对齐（wire 面要形参 / 返回双向）；符号没导出 ≠ 能力没有入口。
- **mock 只 mock 边界外的 I/O**（网络帧 / 文件系统 / 时钟 / 付费端点），内部协议不许替；禁止 `class FakeX implements/extends X`（替的是被测方自己）；`*InMemory` 与扩展点实现可留，短路必须改；合法 mock 只有两类——代价巨大、环境做不了。
- **环境不一致本身就是 bug 来源**：测试里要特殊处理才能过 → 先问产品里怎么处理，优先让测试对齐产品；绕不过写清缺哪个 API。

## 整装与端到端（人工门）

- **门禁只认包内用例**；整装渲染与真机行为是显式人工门，`apps/*` 不设测试门禁，红绿不作为「没验证」的理由。
- 整装渲染（要跑时）：两面都用真清单（`customProvidersOf` + `appClientProviders`）；判据——`#root` 非空且 `innerHTML` 非空、运行期 `console.error` 为零、`Debugger.diagnostics().rows` 全 `started`、`dispose` 后不留临时数据根；`PORT=0` 与 `appEnv` 夹具给端口与数据根；happy-dom 缺口补桩并写明是环境缺口；`dispose` 10s 兜底 + 用例显式预算。
- 门控 e2e：`*.e2e.spec.ts` 在包内 `__tests__/`、默认 `skip`、文件头写门控变量 / 为什么跳过 / 真机命令；门控探环境不只看平台；默认套件只断言「我们生成了什么」。
- **不算证据**：HTTP 200 / web ready；模型驱动 `act()`；在整装里重测组件交互；固定 `setTimeout`；把真机断言塞进默认集；为 e2e 加调试全局钩子（读装配走 `Debugger`）。

## 排查「改了没反应」

```mermaid
flowchart TD
  A[改了没反应] --> B["第 0 层：确认测的是新代码<br/>重启 dev server / 重新构建 → 硬刷新 → 容器比内容哈希"]
  B --> C["按错误串定层<br/>[remote] 传输 · gateway/invoke-failed 端点执行 · reading 'X' 缺字段"]
  C --> D["四层链路从下游往上排除<br/>1 wire 通 → 2 响应被消费 → 3 写进 state → 4 订阅重渲染"]
  D --> E["探针打在消费方自己持有的那个对象上<br/>打印对象身份 + 两侧各读一次；写完就删"]
```

- **版本号不算判据**（本地 registry 允许同版本覆盖）；比内容哈希。
- 症状指纹：改一次不动 + 重启对了 = 增量通道；不动 + 重启也不对 = 写入侧；对了 + 重启丢了 = 持久化。
- `reading 'X'` 是缺字段，不说逻辑错：先问 `X` 由谁写入、键名对不对。四层全健康时根因在「挂错对象」。

## 失败、发布与破坏性命令

- **失败就停下修**或说清阻塞点；不放宽检查、不改断言迁就实现；调试探针当轮删掉（`git diff` 没有一次性代码）。
- **发布**：home 是[设计 npm 发布线](../designs/20261118-npm发布线.md)；命令只有 `just publish-npm`，别拼 `pnpm publish`；CI 在版本 tag（`v*`）上经 npm OIDC 通道带 `--registry https://registry.npmjs.org/` 发 npmjs；本地默认发本地模拟 registry（`http://127.0.0.1:7677/`），真发 npmjs 显式 `--registry`；同版本换内容用 `--force-republish`（只对 loopback）；发布前先 `just build`；dist-tag 随版本号（稳定 `latest` / `-alpha.*` `alpha` / 其余 `next`）；bump 前 `pnpm view` 确认没占用。
- **发布前验收**：`just verify-release`（人工门，不进 CI，默认取带 `dsh.bundle` 的包，可用 `--filter <包>` 单跑）——判据 9 把解包后的每个出口加载一遍、执行 `client.cjs` 的工厂，是「client 半漏挂 `.css.ts` / 图标插件」这类执行期才抛的错的唯一发布前门（`just publish-npm` 的守门只查清单覆盖判据 2，不跑它）。改过 client 半或打包插件后、发之前跑一次。
- **破坏性命令**：`rm -rf` 只对能重建的（`node_modules` / `dist` / 缓存）；`*.sqlite` / 会话库 / 用户数据不能重建——先说清删什么、执行前 `ls -la`、看见数据就停下问；gitignore ≠ 可以删。
