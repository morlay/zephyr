// **生成物格式化**：生成器产出的文本一律过一遍项目的格式化器（oxfmt），产物与手写代码同一套格式。
import { format } from "oxfmt";

/**
 * 用 oxfmt 格式化一段生成文本（文件名决定语言与配置）。
 * @param fileName - 产物路径/文件名（如 `packages/x/src/ui/converted/a.ts`）。
 * @param sourceText - 生成文本。
 * @returns 格式化后的文本。
 * @throws 格式化器报解析错（生成物语法不对，早点红）。
 */
export async function formatGenerated(fileName: string, sourceText: string): Promise<string> {
  const result = await format(fileName, sourceText);
  const first = result.errors[0];
  if (first !== undefined) throw new Error(`[format] ${fileName}: ${first.message}`);
  return result.code;
}
