# 如何验证（装配层）

通用部分（证据矩阵、测试落点、等待纪律、人工门）在[根规范](../../../.agents/standards/HOW_TO_VERIFY.md)；这里只写本层的判据分层与本层特有的验证口径。

## 判据分层（必须）

1. **判据跟着能力走**：每层只验自己拥有的行为；判据放在不拥有该行为的层，绿红就取决于别人的包。
2. **装配层只收清单级检查**：组装能构建、清单可读、清单不撞名、同一令牌二选一在清单里成立、两份清单都装得起来并能干净卸载。不起真后端、不起 vite dev server、不判渲染与行内行为。
3. **两份清单各自装一次**：`onInit` 全跑完、能干净卸载——第二次能成就是第一次真的撤销了。判据：`pnpm exec vitest run apps`（两个 app 各跑一次）。
4. **跨包判据归 `just audit`**：包内检查只判本包能闭环的事；单包验收门依赖别的包的状态 = 局部不闭环。
5. **不判渲染与行内行为**：渲染与交互归各包自检与真机验收；`selectModel` 与 PTC 执行器选择的判据属 `dsh-skill` 与 `dsh-agent-loop`。

## 真进程不作为装配层的门禁（必须）

1. **真后端 + vite + happy-dom 整批跑不进装配层的门禁**：它要的三条门槛（硬超时、独立端口与数据根、能关掉 dev server 与 watcher）是启动器的能力；清单里一旦有人加「真进程生命周期」的行（vite handoff、watcher、常驻子进程），这条门禁就先坏在别人手里。
2. **每次装配用独立端口与独立数据根**：端口由系统分配，数据根 / 装配根 / 起始目录各是一个临时目录；`~/.dsh` 不在任何读点上。
3. **装配结束能关掉服务与 watcher**：vite handoff 由启动器的 `devProviders()` 装，不在 `customProvidersOf()` / `appClientProviders()` 里；卸载后端口不再监听。
4. **真浏览器 / 桌面壳里的界面与往返**是人工门（见[根规范](../../../.agents/standards/HOW_TO_VERIFY.md)的「整装与端到端」）。

## 本层判据的落点（可以）

- 清单级用例在两个 app 各一份（同一套口径，不重复包的行为断言）：
  - `apps/zephyr-custom`：`src/__tests__/host-boot.spec.ts`、`src/client/__tests__/assembly-duplicates.spec.ts`、`src/client/__tests__/client-boot.spec.dom.ts`；
  - `apps/ui-gallery`（最小预览 app，不装业务域）：同样三条 + `src/client/__tests__/client-render.spec.dom.tsx`——装完清单真渲染 root 出陈列页、不抛 `SlotAssemblyError`；它判的是「机制前提（无会话 scope 的兜底）在真实清单上成立」，不是渲染与交互行为。
- 判据方向单向：包内测试不 import 应用的清单，应用也不重复包的行为断言。
- 各包内测试怎么写归各包 `standards/`；测试收集规则归工具链层。
