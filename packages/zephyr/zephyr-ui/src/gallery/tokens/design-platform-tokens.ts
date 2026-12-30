// 从上游 `ui-theme/src/styles/design-platform.css` 解析 token 默认值（浅 / 深两套），不手抄。
//
// 只解析两个块：`body { … }`（浅色）与 `body[data-ds-dark-theme] { … }`（深色）里的 alias / specific 层声明
// （`--dsw-static-*` 是色阶，不进 token 目录）。文件头注释与 `darwin` 平台覆盖层不参与默认值。

/** 一个 token 的浅 / 深默认值（原文，可能是 `var(--dsw-static-…)`）。 */
export interface TokenDefault {
  readonly light: string;
  readonly dark: string;
}

/** 浅色块的开头行。 */
const LIGHT_HEADER = /^body\s*\{\s*$/u;

/** 深色块的开头行。 */
const DARK_HEADER = /^body\[data-ds-dark-theme\]\s*\{\s*$/u;

/** 一条 alias / specific 层声明（`--dsw-alias-x: value;`）。 */
const DECLARATION = /^\s*(--dsw-(?:alias|specific)-[\w-]+)\s*:\s*(.+?);\s*$/u;

type Block = "none" | "light" | "dark";

/**
 * 解析 `design-platform.css` 的浅 / 深 token 默认值。
 * @param css - 样式源全文。
 * @returns token 名 → `{ light, dark }`（缺一侧时用另一侧的值补）。
 */
export function parseDesignPlatformTokens(css: string): Readonly<Record<string, TokenDefault>> {
  const light = new Map<string, string>();
  const dark = new Map<string, string>();
  let block: Block = "none";
  for (const line of css.split(/\r?\n/u)) {
    if (LIGHT_HEADER.test(line)) {
      block = "light";
      continue;
    }
    if (DARK_HEADER.test(line)) {
      block = "dark";
      continue;
    }
    if (block !== "none" && /^\s*\}\s*$/u.test(line)) {
      block = "none";
      continue;
    }
    if (block === "none") continue;
    const matched = DECLARATION.exec(line);
    if (matched === null) continue;
    const name = matched[1] ?? "";
    const value = matched[2] ?? "";
    if (name === "") continue;
    (block === "light" ? light : dark).set(name, value);
  }
  const names = [...new Set([...light.keys(), ...dark.keys()])].sort((left, right) =>
    left.localeCompare(right),
  );
  const result: Record<string, TokenDefault> = {};
  for (const name of names) {
    const lightValue = light.get(name);
    const darkValue = dark.get(name);
    result[name] = {
      light: lightValue ?? darkValue ?? "",
      dark: darkValue ?? lightValue ?? "",
    };
  }
  return result;
}
