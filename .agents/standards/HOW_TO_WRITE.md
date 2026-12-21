# 如何写

写代码时守什么。机械判据不复述：`just lint`（类型 + 规则，配置在 `oxlint.config.ts`）、`just audit`（结构性判据，规则清单见 devkit 的 `AUDIT_RULES`）、`just build`（出口能出活）。这里只留不可机械的判断与图。

## 分层与依赖

```mermaid
flowchart TD
  ASM["装配层 apps/*"] --> EXT["扩展层 agent-ex"]
  EXT --> CAP["能力层 agent"]
  CAP --> FW["框架层 zephyr"]
  FW --> UP["上游只读源码副本"]
```

- 依赖只向下（反向 import / 扩展越界由 `just audit` 判）；上游只读（改上游走 `just vendor sync` / `patch` / `prebuild`）；上游知识只出现在适配行（`just audit` 的「上游包唯一化」）。
- 域包三层——文件放哪由「它是什么」决定，不由「谁用得多」决定（浏览器半见[界面模块](./UI_MODULE.md)）：

```mermaid
flowchart LR
  EP["endpoint/：契约与类型"] --> SV["server/：宿主实现"]
  EP --> UI["ui/：客户端形态与组件"]
  SV ---|"同一 wire 契约"| UI
```

- 装配面只写清单（`provideXxx()`），不写注册；面边界矩阵的唯一 truth 是 devkit 的 `FACE_EDGES`（`just audit` 判），文档不复述；浏览器半不引宿主专属包根（引 `./contract` / `./endpoint`）。
- **上游已有等价能力时，我们的同义抽象就是多余的**——剪法是消费方改用上游，不是在实现里转调；**逐参数比对边界语义**（边界值 / 省略 / 越界写一行），不一致摆进交付、不自行决定产品行为。

## 类型与令牌

- **契约类当令牌**（`@Injectable() abstract class`），不自己 `new InjectionToken`；依赖写字段注入（`inject` / `inject.optional` / `inject.all`），不写 `static inject`、不按字符串取服务（装配语法见[框架层的装配语法](../../packages/zephyr/zephyr/.agents/standards/HOW_TO_WRITE.md)）。
- **`inject.optional` 只在装配期必然就绪时用**（只求值一次，`undefined` 之后不再更新）；可能晚挂或被 `without` 剔除就调用时读，并把「为什么晚挂载」写进同文件注释。
- **按名晚绑定只有一类例外且先证明成环**：`A → B → A` 每条边指名到文件；名字等于某个契约派生名；读到的面按契约收窄。
- **写上游 alias 的前提是「上游那份与我们的面等价」**（要有拿掉我们 provider 的反例）；发布线清单自足（不传宿主 `ctx` boot 一遍）。
- 装配入口不许用 `as never` 传 `ctx`；跨边界 id 用 branded 类型；外部 API 形状以 d.ts 为准；不往别人的接口合并成员（`just lint` 判）。

## 出口与清单

- 清单与出口由 `just build` 写回（手改会被覆盖），规则由 `just audit` 判；**一个面一个入口文件**（`. → src/index.ts`、`./server → src/server/index.ts`、`./ui → src/ui/index.ts`、`./testing → src/testing/index.ts`），入口只 re-export。
- 出口按面开（contract / endpoint / server / ui / testing），谁有消费方谁开；`./ui` 是纯 ESM 面，`./client` 只给 dsh 插件（有前端的包）。
- **bundle 包（dsh 行入口）固定文件**：`src/dsh-bundle.ts` / `src/dsh-bundle.client.ts`，不开源码出口（`exports` 空对象）。
- 依赖版本只写 `workspace:^` 或 `catalog:`（catalog 是版本的唯一 home）；转译器注入的 helper 不声明、由构建内联。
- 开发态清单指源码、发布态清单（`publishConfig.exports`）指 `dist`；`private` 包只写开发态那份；`engines.dsh` 与 `prepublishOnly` 由 `just audit` 判。

## 代码约定

- **注释只留三类**：外部约束、非显然副作用、与外部系统的契约；不复述实现、不陈述事实（该有测试）、不写理由（归 `.agents/`）；导出 API 用 JSDoc。
- **每个 `dispose` / `release` / `undo` 写下来的同时写下调用它的那一行**；生命周期归容器，不归「谁想得起来谁调」。
- **兜底要「让缺失可见」**，不是「让缺失不崩」：缺了它没人知道 → 换启动期硬判 + 一行可定位日志。
- 外部 I/O（数据根 / 时钟 / 网络）作构造参数或 `AppEnv` 给；运行期读 `process.env` 只许显式开关与按变量名读密钥（评审人工；`just audit` 的部署值读点只判 `DSH_HOME` / `homedir` 这类家目录读点）。
- **日志记事件、span 记耗时**：一个出口（`@morlay/zephyr-log`）；跨进程 / 事务 / 运维动作 / agent turn / 批处理必须有 span；远端边界一处埋（`invoke` / `stream`），失败 `setError` 且原样抛；没装日志与跨度时业务照跑。
- **可测试性接缝**：注释说「测试可以替换」就必须留出口；出口按消费方决定形态；加新接缝前先 `rg` 现有出口。

## 描述事实

- **一个描述一个真源**：README / 记录 → 代码；`package.json` 的 `description` → README；schema `description()` → 字段今天的语义；给模型的文案 → 机制。底层不描述上层（包 README 与包级记录只写本包事实）。
- 文件一律写成 markdown 链接（死链 / label / 裸路径由 `just audit` 判）；行内代码是符号与示例，不承担文件引用；行号是债。
- **注册顺序 = 瀑布嵌套顺序**：cordis 的 `_hooks` 先注册的在最外层；要「别人的结果跑完后的最终结果」必须 `{ prepend: true }` 抢最外层；用例断言最内层结果。
- **抑制类开关两侧写满**：`false` = 无条件丢（首次 + 内容变化后再注入都丢）；`true` = 零干预；用例覆盖「首次 × 内容变化」两档。
- **exports 与代码布局一一对应**；入口里出现实现或定义就是放错位置。
