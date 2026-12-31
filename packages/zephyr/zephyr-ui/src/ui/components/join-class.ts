// 拼类名：空串不上 DOM（调用方可能传 `""`）。`src/ui` 面的骨架组件共用这一份（`PageLayout` / `ListContainer` /
// 列表页那几件语义部件），别各写一份过滤。

/**
 * 把若干类名拼成一串（丢掉 `undefined` 与空串）。
 * @param names - 类名（可含空值与空串）。
 * @returns 拼好的类名（可能为空串）。
 */
export function joinClass(names: readonly (string | undefined)[]): string {
  return names.filter((name): name is string => typeof name === "string" && name !== "").join(" ");
}
