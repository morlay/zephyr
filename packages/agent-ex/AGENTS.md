# packages/agent-ex —— 扩展层

> 判断一个东西属不属于这一层，只问一句：**它是「同一个令牌的第二个实现」，还是「往既有装配面追加的一行」？**
> 都不是 → 不属于这里：域语义归能力层（`packages/agent/`），装不装归装配层（`apps/`）。

## 去哪读

1. 本层的红线与判据：本文，唯一权威；别处不重复。
2. 记录树里各放什么：[本层的记录](./.agents/)；设计清单在[本层设计目录](./.agents/CONTENTS.md)。
3. 边界原文（四个扩展各拥有 / 不拥有什么、依赖箭头朝哪边）：[扩展层设计](./.agents/designs/20261113-扩展层.md)。
4. 包级事实：`session-rdb`（[词表](./session-rdb/.agents/GLOSSARY.md)、[门面](./session-rdb/README.md)）· [session-mode](./session-mode/.agents/) · [可配置沙箱](./configurable-sandbox/.agents/) · [消息中心](./notifications/.agents/)；`agent-use`（[门面](./agent-use/README.md)，只有实现，不立记录树）。
5. 词是什么意思：本层没有层术语表，各词的定义者见[定义权地图](../../.agents/GLOSSARY-MAP.md)（`just docs` 生成物）。
6. 格式（命名、篇幅、语气、编号与表格、引用）：根 [文档格式](../../.agents/standards/RECORD_FORMAT.md)。

## 谁负责

1. `packages/agent-ex/**` 是一个域，本份 `AGENTS.md` 是它唯一的 owner 面：跨包的红线与判据只写在这里。
2. 包内怎么做归各包 `.agents/`，门面与用法归各包 `README.md`。
3. 不归这里的四件事：契约与默认实现归能力层（`packages/agent/`），装配顺序与装不装归装配层（`apps/`），bundle 声明归 bundle 层（`packages/dsh-bundle/`），机制归框架层（`packages/zephyr/`）。跨域只报不改。

## 红线与判据

1. **必须** 不新增契约：只实现能力层已有的令牌，或往既有槽位追加行。挂不上判据（要读代码判「能力层有没有这个令牌」），评审人工 —— 评审里先说清「改哪个包 / 换掉谁 / 谁受影响」。
2. **必须** 运行期零上游 import：上游基类与上游行经能力层的出口取（`@morlay/dsh-*/contract` 这类面）。判据：`pnpm exec vitest run packages/agent-ex/session-rdb/src/__tests__/boundaries.spec.ts`，命中必须恰好一行（[具名例外](./session-rdb/.agents/adrs/20261214-上游import的唯一具名例外.md)，只降不升），出现第二处即红。
3. **必须** 扩展之间零依赖，子路径入口只许 `contract` / `testing` / `endpoint`（浏览器半多一个 `ui`；包根不受这条限制）：`just audit` 的「扩展边界」必须 ✓。
4. **必须** 不认识上层（装配层与 bundle 层依赖本层，反向即错）：`rg -n 'from "@morlay/(dsh-bundle|better-session|dsh-session-mode-profile|dsh-configurable-sandbox-profile|dsh-agent-use-profile)' packages/agent-ex -g '*.{ts,tsx}'` 必须零命中。
5. **必须** 替换与剔除成对（同一令牌注册两次直接抛，或消费方拿到空壳）：`rg -n 'without\(' apps/zephyr-custom/src -g '*.ts'`，逐行核每个 `without(X)` 都说得替的是哪一行（扩展，或它顶掉的能力层默认实现）。
6. **必须** 层回归：`pnpm exec vitest run packages/agent-ex` + `just lint`；四个包再各跑一遍**入口 spec**（都经包根出口装配）：
   `packages/agent-ex/agent-use/src/__tests__/agent-use.spec.ts`、`packages/agent-ex/session-mode/src/__tests__/assembly.spec.ts`、
   `packages/agent-ex/configurable-sandbox/src/__tests__/assembly.spec.ts`、`packages/agent-ex/session-rdb/src/__tests__/exports.spec.ts`。
7. **必须** 业务 UI 不写样式（同能力层）：只组合 `@morlay/zephyr-ui` 的组件 / 原语，确需布局细节写同目录 `*.css.ts`（our vars，`vars` 取 `@morlay/zephyr-ui/theme/tokens`）；`just audit` 的「业务 UI 不写样式」必须 ✓（[写法](./.agents/standards/HOW_TO_WRITE.md)）。
