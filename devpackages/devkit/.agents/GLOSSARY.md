# devkit（工具链包）

devkit 包自己的术语：判据、生成物与构建期清单写回；供各层引用，词的定义在链接的记录与代码里。

## 术语

### 判据

**判据名**：
`just audit`（`devkit audit`）里每条检查的名字——`面边界`、`上游包唯一化`、`声明未用`、`扩展边界` 等；
各层只说「按 `just audit` 的哪一项」，不重述规则。扫法与违规形状在[审计判据](./standards/AUDIT_RULES.md)，
规则实现在 `audit/rules.ts` 与 `audit/package-audit.ts`。

**全仓判据**：
扫仓库根的跨包判据（文档、部署值、SQL 转义、目录名、repository、夹具、端点与面、remote 读挂、生成物与源一致）——
逐包扫描看不到别的包的 md / 目录名 / 夹具，所以挂在根上；清单在 `audit/global-checks.ts`，
见[审计判据](./standards/AUDIT_RULES.md)的「全仓」一节。

### 装配

**清单面**：
`package.json` 的读取面——发布集合成员、开发态（顶层 `exports`）与发布态（`publishConfig.exports`）出口表、
`private` 分档；只由 `workspace/manifest.ts` 解释，发布、验收、审计、构建都从它读。

**审计内核**：
把逐包判据（`auditPackage`）→ 根上汇总（`summarizeAudit`）→ 全仓判据在进程内编排起来的那一层
（`audit/kernel.ts`）：报告骨架与退出码在 `audit/report.ts`，脚本入口只做参数翻译；
见[构建与审计](./designs/20261118-构建与审计.md)的决定 6。
