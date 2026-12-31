// `.css.ts` 源的度量读取（node 环境）：把 `vars.<path>` 解析成主题里的实际值（尺度域是 px），
// 让「读样式源钉下限」的判据（`spacing-metrics` / `fieldset-spacing`）对 `*.css.ts` 与 `*.module.css` 同一套口径。
// 只解析尺度域与颜色值（从 `themeValuesOf` 现取，不手抄刻度）。
import { readFile } from "node:fs/promises";
import { themeValuesOf } from "../../../../theme/values/index.ts";

/** 主题值（浅色一套：语义颜色与尺度域是同一份单值）。 */
const THEME = themeValuesOf("light");

/** 是不是普通对象（`Record<string, unknown>` 的 type guard，免得断言）。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** 按点 / 下标路径取主题值（`space["3"]` → `12px`）。 */
function valueAt(path: string): string | undefined {
  let current: unknown = THEME;
  for (const segment of path.matchAll(/\.([A-Za-z0-9_$]+)|\[["']([^"']+)["']\]/gu)) {
    const key = segment[1] ?? segment[2] ?? "";
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return typeof current === "string" ? current : undefined;
}

/** 把一份 `.css.ts` 源里的 `vars.<path>` 换成主题里的实际值（解析不到的留原样并加 `?` 前缀，量值时会抛）。 */
export function resolvedStyleOf(source: string): string {
  return source.replace(
    /vars((?:\.[A-Za-z0-9_$]+|\[["'][^"']+["']\])+)/gu,
    (_match, path: string) => valueAt(path) ?? `?vars${path}`,
  );
}

/** 读一份 `.css.ts` 源并解析成「值已落地」的文本（`gap: 12px,` 这样）。 */
export async function resolvedVanillaSource(relative: string, base: string | URL): Promise<string> {
  const raw = await readFile(new URL(relative, base), "utf8");
  return resolvedStyleOf(raw);
}

/** 取 `export const <name> = style({ … })` / `recipe` 的块正文（按配对花括号切）。 */
export function styleBlockOf(source: string, name: string): string {
  const start = source.indexOf(`export const ${name} = `);
  if (start < 0) throw new Error(`源里没有导出 ${name}`);
  const open = source.indexOf("{", start);
  if (open < 0) throw new Error(`${name} 的样式对象找不到`);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    const ch = source[index];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  throw new Error(`${name} 的样式对象没有闭合`);
}
