# devpackages/ —— 工具链层

> 判断一个东西属不属于这层，只问一句：**它是「判据、生成物」，还是「构建期写回」？**
> 是 → 这里。产品行为归各产品包，发布集合与版本归仓库根规则。

本层出三样东西：**判据**（`just audit` → `devkit audit`）、**生成物**（`dts-prepare` 的声明树、`typert-generator` 的类型产物、
`contract-generator` 的契约 / 端点 / 位置与字典定义面、`devkit docs` 的定义权地图、`theme-generator` 的主题契约树与浅 / 深值树）、**构建期清单写回**（`devkit build` 写各包 `exports` 与 `dist`）。**不拥有产品行为与发布面**：五个包 `private`，不进发布集合，也不被产品包 import。
上游同步执行器住技能目录（[`.agents/skills/zephyr-upstream-sync/`](../.agents/skills/zephyr-upstream-sync/SKILL.md)），不在这里。

五个包：[`devkit`](./devkit/README.md)（构建、判据、文档生成、发布线子命令）· [`contract-generator`](./contract-generator/README.md)（契约面与端点面）·
[`typert-generator`](./typert-generator/README.md)（typert 产物）· [`theme-generator`](./theme-generator/README.md)（主题契约树与浅 / 深值树）·
`dts-prepare`（声明树与进程锁，没有用户面：不立 README，只有设计记录）。

## 三条红线

1. **生产代码不 import 任何产品包。** 本层只读清单与源码（AST、`package.json`、文件路径）；测试里借 `@morlay/zephyr/testing` 是唯一例外。
   判据一改全仓绿红同时变 —— 改动先说清「改哪条判据、谁会变红、基线动不动」，再动代码。
2. **工具链不进发布面，也不被产品包依赖。** 产品包只在 `scripts` 里按命令调它（`pnpm exec devkit build`），不在 `dependencies` 里依赖它。
3. **生成物不手改。** 声明树、类型产物、`dist`、清单写回、主题契约树与值树都由命令生成：手改会被下一次 `just dts` / `just build` 覆盖，
   而且在两次生成之间留一个没有出处的差异。

## 判据（可执行的那部分）

1. **不依赖产品实现、不 import 上游**：

```sh
rg -n '^import .*from "@morlay/' devpackages -g '*.ts' | grep -v __tests__          # 生产代码零命中
rg -n '^import .*from "@deepseek-ai/' devpackages -g '*.ts' | grep -v __tests__   # 生产代码零命中：上游源码面按路径读，不 import
# 测试里的 `@morlay/zephyr/testing` 是唯一例外；夹具文本里行首的 `import`（如 `client-minify.spec.ts` 待打包的源码）不是本层的依赖。
```

2. **不进发布面**：`grep -c '"private": true' devpackages/*/package.json`（每个 1）。
3. **判据优先于规范文本**：「能机械检查的规则必须做成工具，不靠文档约束」（[仓库根规则](../AGENTS.md)）。本层已有的判据清单见 `devkit audit`；
   **新写进 `standards/` 的判据，先问一句「能不能做成一条会红的检查」**——能就做成规则，只在做不成（要靠判断）时才写「评审人工」。
4. **判据可复现**（同一 HEAD、同一命令、同一结论）：`just audit` 连跑两次，把两份输出排序后 `diff` 必须无差异；报告按固定顺序打、行内包名排序，同输入同输出。
5. **生成物可复现**：`just dts && just build` 之后 `git status --porcelain` 里没有 dist / 声明树差异；`git status --porcelain vendor/` 为空（改上游只走同步链路）。
6. **包级 spec**：`pnpm exec vitest run devpackages`。

红的项是不是「本层坏了」，看两件事：条目集合可复现；每一项的规则家在
[`devkit`](./devkit/.agents/designs/20261118-构建与审计.md) 与[根规范](../.agents/standards/HOW_TO_VERIFY.md)。

## 记录

层记录在 [`./.agents/designs/`](./.agents/designs/) · [`./.agents/adrs/`](./.agents/adrs/)：[本层设计目录](./.agents/CONTENTS.md) · [工具链层的边界原文](./.agents/designs/20261113-工具链层.md)（各包拥有什么、判据名归谁、与上游只读副本的关系）。
包级：[`devkit/.agents/`](./devkit/.agents/)（设计[构建与审计](./devkit/.agents/designs/20261118-构建与审计.md)、ADR、规范 `AUDIT_RULES.md` / `HOW_TO_VERIFY.md` / `TYPE_GATE.md`（类型门与两套检查器的覆盖差：类型门就是 `just lint`）/ `CLIENT_BUILD.md`（client 半的构建规则）、术语表 `GLOSSARY.md`）·
[`typert-generator/.agents/`](./typert-generator/.agents/)（设计[用 AST 合成 typert 产物](./typert-generator/.agents/designs/20261016-AST合成typert产物.md)、ADR、规范）·
[`contract-generator/.agents/`](./contract-generator/.agents/)（设计[契约投影与关面](./contract-generator/.agents/designs/20261210-契约投影与关面.md)、ADR、规范 `CONTRACT_SHAPES.md` / `CONTRACT_MIGRATION.md` / `GENERATOR_JUDGMENTS.md`）·
[`dts-prepare/.agents/`](./dts-prepare/.agents/)（设计[声明树与进程锁](./dts-prepare/.agents/designs/20261221-声明树与进程锁.md)）。
记录格式与 home 规则见[仓库根规则](../AGENTS.md)，这里不重复。
