// **CLI 参数解析**：把 `process.argv` 收成一份 `CliArgs`（`cli.ts` 只负责调度）。
//
// 分开的理由：参数解析是可单测的纯函数（不读盘、不生成），`cli.ts` 剩下的只是「按参数调哪个入口」。
import { parseFaces, type Face } from "./faces.ts";

/** 转换产物的缺省输出目录（不落盘时看文本，落盘时写这里）。 */
export const DEFAULT_CONVERT_OUT = ".scratch/converted";

/** 用法文案（缺参时打印）。 */
export const USAGE =
  "用法: cli.ts <upstreamRoot> [--write] [--owner <本仓包名>…] [--face <面>[,<面>…]…] [--convert <上游包名>…] [--out <目录>] [上游包名…]";

/** CLI 参数（解析后的形状）。 */
export interface CliArgs {
  /** 上游根（位置参数第一个）；缺参时 `undefined`。 */
  readonly upstreamRoot?: string | undefined;
  /** 上游包筛选（其余位置参数；空 = 分域表里的全部）。 */
  readonly packages: readonly string[];
  /** `--owner`：只生成这些本仓包。 */
  readonly owners: readonly string[];
  /** `--convert`：转换这些上游包的 client 入口。 */
  readonly converts: readonly string[];
  /** `--out`：转换产物输出目录。 */
  readonly outDir: string;
  /** `--face`：只产这些面（空 = 全部）。 */
  readonly faces: readonly Face[];
  /** `--write`：落盘。 */
  readonly write: boolean;
}

/**
 * 解析 CLI 参数。
 * @param argv - 参数表（不含 node 与脚本路径，即 `process.argv.slice(2)`）。
 * @returns 解析后的参数。
 * @throws 未知选项、缺参数的选项、未知的面。
 */
export function parseCliArgs(argv: readonly string[]): CliArgs {
  const positional: string[] = [];
  const owners: string[] = [];
  const converts: string[] = [];
  const faceValues: string[] = [];
  let outDir = DEFAULT_CONVERT_OUT;
  let write = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === undefined) continue;
    if (argument === "--write") {
      write = true;
      continue;
    }
    if (
      argument === "--owner" ||
      argument === "--convert" ||
      argument === "--out" ||
      argument === "--face"
    ) {
      const next = argv[index + 1];
      if (next === undefined) throw new Error(`[args] ${argument} 缺参数`);
      index += 1;
      if (argument === "--owner") owners.push(next);
      else if (argument === "--convert") converts.push(next);
      else if (argument === "--out") outDir = next;
      else faceValues.push(next);
      continue;
    }
    if (argument.startsWith("--")) throw new Error(`[args] 未知选项 ${argument}`);
    positional.push(argument);
  }
  const [upstreamRoot, ...packages] = positional;
  return {
    ...(upstreamRoot === undefined ? {} : { upstreamRoot }),
    packages,
    owners,
    converts,
    outDir,
    faces: parseFaces(faceValues),
    write,
  };
}
