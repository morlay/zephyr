#!/usr/bin/env node
// `just audit` 的「`remote.<组>` 读 ↔ 挂闭合」一步（两条判据互为反面）。
//
// **全仓**判据：扫描侧是 `packages/**` 的所有承载者，挂载点与读者可能不在同一个包
// （读者多在 `vendor/**` 里以 `inject: ['remote.x']` 的字符串出现），所以只能在根上跑，
// 不能塞进任何单包的 `__tests__`（用户裁决：测试边界错误，跨包判据不许成为单包验收门）。
//
// 判据本身在 `remote-mount-closure.ts`；这里只做报告与退出码。
//
// **CI 时序**：`just audit` 目前不进 CI（门是任务 f8，前置是本条门清零），所以这条判据的**当前门**
// 只有本地 `just audit` / `pnpm exec vitest run devpackages`。见
// `devpackages/devkit/.agents/adrs/20261202-跨包判据归audit不归包内用例.md`。
import { scanRemoteMountClosure } from "./remote-mount-closure.ts";

const report = await scanRemoteMountClosure(process.cwd());
const label =
  "remote.<组> 的读 ↔ 挂闭合（判 " +
  String(report.mounted.length) +
  " 个挂载组 / " +
  String(report.readers.length) +
  " 个按名字读的组，扫 " +
  String(report.files) +
  " 份源文件";

if (report.violations.length === 0) {
  console.log("✓ " + label + "）");
  process.exit(0);
}

console.log("✗ " + label + "，" + String(report.violations.length) + " 处不闭合）");
for (const violation of report.violations) {
  console.log(
    "    " +
      (violation.group === "" ? "(无组名)" : "remote." + violation.group) +
      (violation.file === "" ? "" : "  " + violation.file),
  );
  console.log("      ↳ " + violation.detail);
}
process.exit(1);
