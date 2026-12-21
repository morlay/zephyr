# packages/zephyr —— 框架层

> 判断一个东西属不属于这一层，只问一句：**它认识任何域吗？** 不认识 → 这里；认识 → 上层（`agent` / `agent-ex` / `dsh-bundle` / 装配层 / 桌面）。
> 本层只放「谁都能用、且不认识任何域」的机制；上层只能经本层的出口与契约使用它，**反向依赖即错**。

## 去哪读

| 想知道                                       | 读哪里                                                                                                                                                                                                                                                                                    |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 本层各块拥有什么、依赖箭头朝哪边（边界原文） | [框架层设计](./.agents/designs/20261113-框架层.md)                                                                                                                                                                                                                                        |
| 代码怎么写、怎么验证                         | [写法](./zephyr/.agents/standards/HOW_TO_WRITE.md) · [验证](./zephyr/.agents/standards/HOW_TO_VERIFY.md) · [依赖声明](./.agents/standards/HOW_TO_DECLARE_DEPS.md) · [类型纪律](./.agents/standards/TYPES_ON_BOUNDARIES.md) · [UI 机制写法](./zephyr-ui/.agents/standards/HOW_TO_WRITE.md) |
| 词是什么意思                                 | [本层术语表](.agents/GLOSSARY.md)；定义权在[定义权地图](../../.agents/GLOSSARY-MAP.md)                                                                                                                                                                                                    |
| 设计与决策                                   | 层记录在[本层记录树](./.agents/)；包级记录在各包 `.agents/`                                                                                                                                                                                                                               |
| 跨层：扩展在两套装配里要满足什么             | [扩展在两套装配里的等价](../../.agents/designs/20261126-扩展在两套装配里的等价.md)                                                                                                                                                                                                        |
| 命令与版本                                   | [命令入口](../../justfile)（`just --list`）· [版本与工具链](../../mise.toml)                                                                                                                                                                                                              |

包级边界与判据：各包的 `.agents/standards/BOUNDARIES.md`（`zephyr-app` · `zephyr-cli` · `zephyr-dev` · `zephyr-log`）。

## 谁负责

本层 owner 是本文件。管辖 `zephyr` · `zephyr-app` · `zephyr-ui` · `zephyr-dev` · `zephyr-cli` · `zephyr-rdb` · `zephyr-log` · `zephyr-desktop-*` · `dsh-oxc-node`（引导：TS 运行时 loader）。

**改代码前先确认改动点**：改哪个包 / 改什么语义（哪个入口、哪个行为、为什么必须在这一层而不是上层）/ 谁受影响。

## 红线

1. **不认识域。** 不 import 任何上层包：`@morlay/dsh-*` / `@morlay/session-*` / `@morlay/agent-*` / `@morlay/better-session` / `@morlay/configurable-sandbox`。层内互引只按设计里那条箭头走。
2. **不改变 cordis 的运行时语义。** 容器生命周期、fiber、`effect`、waterfall 归上游 `@deepseek-ai/cordis`；本层只加**表达方式**（令牌表、装配清单、预检、静态检查）。
3. **不 fork 上游 client 包。** 要改行为就用适配行接管；上游一变只改适配行。
4. **投影契约：上游的一条不缺、一条不多。** 面是生成物（`src/contract/*.contract.ts`，由 `@local/contract-generator` 重跑；命令见该包 README）；上游有而生成器读不到的写 `契约归属：待生成`，上游没有的另立 `@Injectable` 契约由适配层桥接——**不许往投影契约上加方法**。理由与三种形态见[生成器定义契约、自定义实现对齐契约](../../devpackages/contract-generator/.agents/designs/20261210-生成器定义契约自定义实现对齐契约.md)。

## 判据

1. 依赖方向：`rg -n 'from "@morlay/' packages/zephyr -g '*.ts' | grep -v '@morlay/zephyr'` 零命中；`just audit` 的层方向判据同时看着。
2. 部署值不进机制：数据根 / 端口 / 模型 / 凭证由装配层给；本层只认 `ZEPHYR_` 前缀的诊断开关（`ZEPHYR_DEBUG_*` / `ZEPHYR_LOG_*`）。
3. 契约面不许手写投影：`just audit`（判三种形态，实现在 `devpackages/devkit/src/audit/package-audit.ts` 的「契约面不许手写投影」）。
4. 上游包唯一化判据对本层豁免：同一个上游包允许被本层多个包共用——**别为了让判据变绿去合并本层的包**。
5. 层回归：`just test packages/zephyr packages/zephyr-desktop` + `just lint`。

记录格式与 home 规则见[仓库根规则](../../AGENTS.md)，这里不重复。
