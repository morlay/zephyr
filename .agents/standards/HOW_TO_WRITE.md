# 如何写

写代码时守的约束：判据是命令，不是口头约定。`just lint`（类型 + 规则）、`just audit`（面边界 / 依赖声明 /
扩展边界）、`just build`（出口能出活），任一红就是不合规。包的清单与出口见[包的清单与出口](./PACKAGE_EXPORTS.md)，
类型与依赖注入见[类型与令牌](./TYPES_AND_TOKENS.md)，注释、日志与接缝见[代码约定](./CODE_CONVENTIONS.md)。

## 判据一览

| 判据       | 命令                                     | 判什么                                                                                    |
| ---------- | ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| 类型与规则 | `just lint`                              | oxlint `typeAware` + `typeCheck`（[lint 配置](../../oxlint.config.ts)），全仓             |
| 面边界     | `just audit`                             | root / ui / server 互相越界即红                                                           |
| 依赖声明   | `just audit`（`--write` 一键删）         | 声明却没用到的依赖即红；保留理由只在[判据表](../../devpackages/devkit/src/audit/rules.ts) |
| 扩展边界   | `just audit`                             | `packages/agent-ex/*` 的入口越界与扩展间互相依赖                                          |
| 出口能出活 | `just build`                             | 有 TS 源码入口的包，产物与 `exports` 对得上                                               |
| 格式       | `just fmt` / `pnpm exec oxfmt --check .` | 换行、引号、表格对齐                                                                      |

## 分层与依赖方向

依赖只许向下：`apps/*` → `packages/agent-ex/*` → `packages/agent/*` → `packages/zephyr/*` →
`vendor/deepseek-harness`。索引见[系统设计](../designs/20260917-系统设计.md)：各层职责与三种形态（适配行 /
本地实现 / 本地新增）在层设计里，这里只留判据。

- **反向依赖即错**：`agent` 不 import `agent-ex`；`zephyr` 不认识任何域包；装配面只写清单。
  判据：`just audit` 的「扩展边界」与「面边界」两项。
- **上游只读**：`vendor/**` 与 `node_modules` 不许手改；改上游只走 `just vendor sync` / `patch` /
  `prebuild`（[vendor 的命令](../../vendor/justfile)）。判据：`git status vendor/` 为空。
- **上游知识只出现在适配行**：上游的类型、字符串标识、私有字段名不泄漏到消费侧；替换实现走同一令牌的
  第二个适配器。判据：`just audit` 的「上游包唯一化」——同一上游面只许一个本地 owner（`zephyr` 组豁免）。

### 域包的三层（`endpoint` / `server` / `ui`）

文件放哪一层由「它是什么」决定，不由「谁用得多」决定；浏览器半另见[界面模块](./UI_MODULE.md)。

| 层          | 放什么                                                                                                                                                      | 不该有             |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `endpoint/` | 接口定义：`@RemoteGroup({ name })` 契约类、请求与应答类型、组名函数                                                                                         | 实现、`$mount`、UI |
| `server/`   | host 侧实现：`extends <Endpoint>` 的实现（类上标 `@RemoteGroup()`）与 `*EndpointDefault`，**不写注册**                                                      | client 形态、UI    |
| `ui/`       | 客户端形态（`*.endpoint.client.ts`：`extends remoteClientOf(<契约>)`，只声明这一组，**不写 `$mount`**——挂载归装载行 `RemoteGroupsClient`）与本组组件 / 槽位 | 契约、只做挂载的类 |

自查判据：ui 面里没有 `*.contract.ts`；`endpoint/` 里没有实现、没有 `registerRemoteGroup`；`server/` 里没有
`@RemoteClientDecorator()`、没有只做 `$mount` 的 `*.binding.ts` / `*mount.ts`（注册归装配入口的
`provideRemoteGroups()`）。

## 换上游抽象

- **上游已有等价能力时，我们的同义抽象就是多余的**——不因「已有消费方」而保留。剪法是**消费方改用上游**，
  不是「我们的实现内部调上游」（后者仍是一层要跟的壳）。判据：逐个成员问「它承载了什么上游没有的语义」，
  答不出就删，答得出就只留那一句。
- **逐参数比对语义，不只比对签名**：`atSeq: number` 两边都是 number，但「吸附到下一个 `turn/end`」与
  「精确 inclusive」决定切在哪一条事件上，省略时的默认边界也不同。判据：改调用点之前把每个参数的
  **边界语义**写成一行（边界值 / 省略 / 越界三者都要）；两边不一致的摆进交付，不自行决定产品行为。

## 面边界

包内的面：`root`（包根的 `index.ts`）、`server`、`ui`、`client`（上游 client 包的适配）、`compat`，
以及共享面 `contract` / `endpoint`。矩阵的唯一 truth 是 [`FACE_EDGES`](../../devpackages/devkit/src/audit/rules.ts)，
由[逐包判据](../../devpackages/devkit/src/audit/package-audit.ts) 判：

| 从 ＼ 到                   | 面内 `./` | `contract` | `endpoint` | `server` | 包根                   |
| -------------------------- | --------- | ---------- | ---------- | -------- | ---------------------- |
| `ui` / `client` / `compat` | ✓         | ✓          | ✓          | ✗        | ✗                      |
| `endpoint`                 | ✓         | ✓          | ✓          | ✗        | ✗                      |
| `contract`                 | ✓         | ✓          | ✗          | ✗        | ✗                      |
| `server`                   | ✓         | ✓          | ✓          | ✓        | ✓                      |
| 包根                       | ✓         | ✓          | ✓          | ✓        | —（**唯独不许 `ui`**） |

- **`root ↔ server` 双向都允许**（唯一双向通的一对面）：包根要列端点实现与装配行，端点实现要读包根的服务；
  实测不成环（`import/no-cycle` 零命中）。所以「包根永不转出 server」是个别案例，不是普遍规律。
- **判据只覆盖生产代码**：`__tests__` 不参与面边界（测试装整个应用是正当的）。
- **装配面只写清单**：`apps/zephyr-custom` 的 `providers` 与 `zephyr.config.ts`，生命周期归 `@morlay/zephyr-cli`。
  判据：`just custom build` 能构建 + 清单评审（apps 不设测试门禁）。
- **浏览器半不引宿主专属的包根**：包根若只出宿主面，浏览器半只引它的 `./contract` / `./endpoint`。
  判据：ui / client 面里 `from "node:` 与宿主包根的 import 均为 0，`just audit` 的 `ui→host` 兜住越界。
