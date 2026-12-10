#!/usr/bin/env node
// `just audit` 的**业务包不写 SQL** 那一步（挂在根汇总，不是逐包：基数是跨包的一张全仓表）。
//
// 判据本身在 `sql-escapes.ts`；这里只做报告与退出码。
import { scanSqlEscapes } from "./sql-escapes.ts";

const { files, violations, staleBaselines } = await scanSqlEscapes(process.cwd());

// 一个文件都没判到 = 判据没跑起来：**不能当通过**（与 `docs-scan.ts` / `deploy-scan.ts` 同口径）。
if (files === 0) {
  console.error("✗ 业务包不写 SQL：一个文件都没判到（判据没跑起来，别当通过）");
  process.exit(1);
}

console.log(
  (violations.length === 0 && staleBaselines.length === 0 ? "✓ " : "✗ ") +
    "业务包不写 SQL（`fragment()` / `raw()` 只许在框架层：判 " +
    String(files) +
    " 个生产文件）",
);
for (const violation of violations) {
  console.log("    " + violation.file + ":" + String(violation.line) + "  " + violation.what);
  console.log("        问题 | " + violation.why);
}
// 基线没跟上也红：多一处是「新写的 SQL 进来了」，少一处是「搬完了却没把数降下来」——
// 两头都红，「只降不升」才是一条机械判据而不是一句口号。
for (const stale of staleBaselines) console.log("    " + stale);
process.exit(violations.length === 0 && staleBaselines.length === 0 ? 0 : 1);
