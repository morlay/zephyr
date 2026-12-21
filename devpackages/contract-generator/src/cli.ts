import { resolve } from "node:path";
import { parseCliArgs, USAGE } from "./args.ts";
import { runConvert } from "./convert-run.ts";
import { generateContracts } from "./generate.ts";

// 预演 / 迁移用 CLI（**缺省不写产物**，只打印会生成什么）。参数解析在 `args.ts`（可单测），
// 面清单在 `faces.ts`；这里只负责按参数调度哪个入口。
//
// `--write` 才落盘。迁移是逐步做的：先生成、再看 diff、确认等价了才替换手写版。
// `--owner` 按**本仓包**筛（迁移时按包推进，比按上游包方便）。
// `--face` 只产列出来的面（可重复、可逗号分隔）：`--face contract,contract-client --face endpoint`。
// `--convert` 单独跑**client 入口转换**：把上游 `src/client/index.ts` 拆成我们的行（`*.converted.ts`），
// 产物写 `--out`（缺省是临时产物目录 `DEFAULT_CONVERT_OUT`，不进仓库；只产文本不落盘）。
//
// `--g11` 单独跑**承载者出口收尾**：扫全仓生成物，把它们引用的 `@morlay/<owner>/contract` 名字补到
// 承载者的契约面上。为什么要有独立入口：按 `--owner` 逐个生成时，跨包引用（A 的端点引 B 的契约）
// 在任何一次调用里都看不全——同一个 import 语句里的第二个名字尤其容易漏。
let args;
try {
  args = parseCliArgs(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(USAGE);
  process.exit(1);
}
if (args.upstreamRoot === undefined) {
  console.error(USAGE);
  process.exit(1);
}
const upstreamRoot = resolve(args.upstreamRoot);
if (args.converts.length > 0) {
  const artifacts = await runConvert({
    upstreamRoot,
    upstreams: args.converts,
    outDir: args.outDir,
    write: args.write,
  });
  for (const artifact of artifacts) {
    console.log(artifact.path);
    if (!args.write) console.log(artifact.text.replace(/^/gm, "    "));
  }
  process.exit(0);
}
const artifacts = await generateContracts({
  upstreamRoot,
  packages: [...args.packages],
  owners: [...args.owners],
  faces: args.faces,
  write: args.write,
});
for (const artifact of artifacts) {
  console.log(artifact.owner + " (" + String(artifact.files.length) + " 个文件)");
  for (const file of artifact.files) {
    console.log("  " + file.path);
    if (!args.write) {
      const head = file.text
        .split(String.fromCharCode(10))
        .slice(0, 3)
        .join(String.fromCharCode(10));
      console.log(head.replace(/^/gm, "    "));
    }
  }
}
