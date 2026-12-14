# 如何验证

「验证过」= 有**最小充分**的证据，并且贴出真实输出。命令入口在根[命令入口](../../justfile)（`just --list`），
版本见[版本与工具链](../../mise.toml)。判据不够时补证据，不靠「应该没问题」。测试怎么写见[怎么测](./HOW_TO_TEST.md)，
「改了没反应」怎么查见[怎么排查](./HOW_TO_DEBUG.md)。

## 证据矩阵

按改动落在哪选证据，够用就好——不要反射式跑全量。**门禁 = 包级 vitest + `just audit` + `just lint` + `just build`**；
组装起来能不能跑，用 `just custom build` 与清单评审看，**`apps/*` 不设测试门禁**（判据下沉到能力层与扩展包）。

| 改动                        | 至少跑                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------- |
| 单包源码                    | `pnpm exec vitest run packages/<family>/<pkg>/src`；接缝见该包 `.agents/standards/`                 |
| 跨包契约 / 公共类型面       | 涉及包的测试 + `just test`                                                                          |
| 面边界 / 依赖清单           | `just audit`（逐包跑、根上汇总；`--write` 删未用依赖）                                              |
| 浏览器半（client 渲染）     | 该包 ui 面的 `__tests__`；整装渲染不是门禁，见[真装配与端到端](./HOW_TO_E2E.md)                     |
| 装配清单 / 组装（`apps/*`） | `just custom build`（能构建）+ 清单可读性（评审）；apps 不设测试门禁                                |
| 构建 / 出口 / 发布产物      | `just build`                                                                                        |
| 类型与规则                  | `just lint`                                                                                         |
| 文档与记录                  | 相对链接可达（`just audit` 的「文档引用」）；行内代码只写符号与命令                                 |
| vendor 上游（同步 / patch） | `just test` + `just lint` + `just build`；步骤见[上游同步](../skills/zephyr-upstream-sync/SKILL.md) |

## 装配期错误：能在装配前静态算的，不要留到装配期

装配期才暴露的错误（重复注册 / 缺提供者 / 顺序错）**不需要 boot** 就能验：boot 慢、要 DOM、要 socket，而「跑不起来」时
它恰好是最先被跳过的那一步——于是测试全绿、dev 崩。

| 要抓的错                             | 静态算法                                | 已有判据                                                                                                 |
| ------------------------------------ | --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 同名重复注册（`provide` 第二次就抛） | 算每个条目会 `provide` 的服务名，查重复 | [撞名用例](../../apps/zephyr-custom/src/client/__tests__/assembly-duplicates.spec.ts)                    |
| 清单缺提供者（依赖了没装的行）       | 算 `inject` 面 × 清单提供的名字，求差   | `mountBundleAlone`（`@morlay/zephyr-app/testing`）                                                       |
| 形状能不能被两套接受                 | 拿**真**上游实现跑一次挂载 / 调用       | [形状可移植的用例](../../packages/zephyr/zephyr-app/src/__tests__/remote-descriptor-portability.spec.ts) |

算名字时要跳过两类条目（否则假红）：多值令牌；`InjectionToken` 造的纯令牌（`meta.value === true`）——后者是
`fromCordis(...)` 适配行，服务由上游插件按自己的名字发布，装配器不 `provide`。

## 交付与发布

- **发布线（集合、形态、版本、通道、验收）的 home 是[设计 npm 发布线](../designs/20261118-npm发布线.md)**；这里只写验证入口。
- **三条通道**：GitHub Packages 只走 CI（[CI 流程](../../.github/workflows/ci.yml) 的 `publish` 在 `main` / `next` 推送且检查通过后发未发布的新版本）；
  npmjs 只经本地 `just publish-npm`（[ADR-npmjs 发布走本地命令](../adrs/20261118-npmjs发布走本地命令.md)）。其他形式的 `pnpm publish` 一律禁止。
- **本地模拟 registry 是默认地址**：`just publish-npm` 不带 `--registry` 时发到[本地模拟 registry](../../tool/npr/README.md) 的 verdaccio
  （`http://127.0.0.1:7677/`）——手滑跑一条只会发到本机；真发 npmjs 必须显式写 `--registry https://registry.npmjs.org/`。
  演练：`docker compose -f tool/npr/compose.yml up -d` → `just publish-npm --dry-run` → `just publish-npm`；
  同名同版本换内容用 `--force-republish`（只对 loopback registry 开放，真 registry 上那是真删除）。
- **registry 由 scope 映射兜底**：`pnpm-workspace.yaml` 的 `registries` 把 `@morlay` 指向本地；scope 级映射会盖掉命令行
  `--registry`，所以 `publish.ts` 逐次用 `--config.@morlay:registry=<url>` 覆盖。
- **发布前先构建**：`just build`（清单、产物与声明树都在这一步，声明树不由人工先跑 `just dts`）；发布顺序由 pnpm 按依赖图串行排。
- **`check` job 是唯一的质量门**：`just prepare` → `just dts` → `just lint` → `just test`（注入 `TEST_PG_URL`）；
  `publish` job 接着 `just prepare` → `just dts` → `just build` → `just publish`，与本地判据同一套命令。
- **dist-tag 随版本号走**：稳定版 → `latest`；`-alpha.*` → `alpha`；其余预发布 → `next`，预发布绝不落 `latest`。
- **bump 前确认版本号没被占用**：`pnpm view <pkg>@<新版本> version`；撞号的表现是「提交了、包没更新」。

## 失败怎么处理

- 相关检查失败就停下修掉，或说清阻塞点；不要推着「CI 可能会过」往下走。像环境问题的先证明：记下确切命令、失败用例、
  平台差异，再判断是环境还是回归。
- 不要为了过验收放宽检查（降阈值、跳过用例、缩覆盖），也不要改断言迁就实现。
- **调试探针当轮删掉**：判据是 `git diff` 里没有「只为这一次验证」的代码。
- **日常验证不起真服务**：`just custom dev` / `preview` 绑端口、装依赖，卡住的是验证本身；装配链回归用
  `just custom build` 的产物与各包行为用例覆盖。

## 破坏性命令：先说清删什么

**`rm -rf` 只对「能指出怎么重建」的东西用**；指不出来的，就不该被删。

| 东西                               | 能重建吗 | 怎么重建                         |
| ---------------------------------- | -------- | -------------------------------- |
| `node_modules` / `dist` / 各类缓存 | 能       | `just dep` / `just build` / 重装 |
| `*.sqlite` / 会话库 / 用户数据     | **不能** | 删了就是删了                     |

- **给命令的一方**：先说清「它会删掉什么、哪些不可重建」；说不出来就先停，让对方 `ls -la` 一遍再给。
- **执行的一方**：`rm -rf` 前先 `ls -la` 那个目录；看见 `*.sqlite` / `*.db` / 用户数据就停下来问。
- **gitignore ≠ 可以删**：被忽略的往往是运行时产物，而运行时产物里有真数据（会话库就是）。
