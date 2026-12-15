// **面清单**：生成器产哪些面（`--face` 的合法取值）与「本次要不要产某个面」。
//
// 分域表的 `faces` 是**覆盖推断**（这个上游包该不该产某面）；`--face` 是**本次运行**只产哪些面。
// 两者是 AND：分域表说包不产某面 → 永远不产；`--face` 没列 → 本次跳过。

/** 生成器的一个面。 */
export type Face =
  | "contract"
  | "contract-client"
  | "endpoint"
  | "slot-definitions"
  | "locale-definitions";

/** 全部面的清单（`--face` 的合法取值，也是用法文案里的那一行）。 */
export const FACES: readonly Face[] = [
  "contract",
  "contract-client",
  "endpoint",
  "slot-definitions",
  "locale-definitions",
];

/**
 * 值是不是一个面。
 * @param value - `--face` 的一个取值。
 * @returns 是则为 true。
 */
export function isFace(value: string): value is Face {
  return (FACES as readonly string[]).includes(value);
}

/**
 * 解析 `--face` 的取值：可重复、可逗号分隔（`--face contract,endpoint --face slot-definitions`）。
 * @param values - 每次 `--face` 的原始取值。
 * @returns 面清单（去重、按出现顺序）；空输入给空数组（= 全部面）。
 * @throws 取值里有未知的面。
 */
export function parseFaces(values: readonly string[]): Face[] {
  const out: Face[] = [];
  for (const value of values) {
    for (const raw of value.split(",")) {
      const name = raw.trim();
      if (name === "") continue;
      if (!isFace(name))
        throw new Error(`[faces] 未知的面 "${name}"（可用：${FACES.join(" / ")}）`);
      if (!out.includes(name)) out.push(name);
    }
  }
  return out;
}

/**
 * 本次要不要产某个面。
 * @param faces - 本次的面筛选（空 / `undefined` = 全部）。
 * @param face - 要问的那个面。
 * @returns 要产则为 true。
 */
export function faceEnabled(faces: readonly Face[] | undefined, face: Face): boolean {
  return faces === undefined || faces.length === 0 || faces.includes(face);
}
