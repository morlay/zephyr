// 判据：`slotsRecipe`（Panda `sva` 的最小等价）的行为与类型 —— 每个 slot 一个类名（没样式的 slot 空串）、
// 设计变体与 ui-sdk state 字段共用一套 variants、defaultVariants / compoundVariants 生效。
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { demoRecipe } from "./slots-recipe.fixture.css.ts";

/** 类名看起来正常：非空、没有 `undefined`、没有多余空白。 */
function expectCleanClassName(className: string): void {
  expect(typeof className).toBe("string");
  expect(className).not.toContain("undefined");
  expect(className).not.toMatch(/^\s|\s$/u);
  expect(className).not.toMatch(/\s{2,}/u);
}

/** 两个类名串里不同的那个类（`b` 比 `a` 多出来的类）。 */
function extraClass(a: string, b: string): readonly string[] {
  const base = new Set(a.split(" ").filter((part) => part !== ""));
  return b.split(" ").filter((part) => part !== "" && !base.has(part));
}

describe("slotsRecipe（多 slot recipe）", () => {
  test("返回每个 slot 一个类名：有样式的非空，没样式的 slot 是空串", () => {
    const result = demoRecipe();
    expect(Object.keys(result).sort()).toEqual(["description", "empty", "label", "root"]);
    expect(result.root).not.toBe("");
    expect(result.label).not.toBe("");
    expect(result.description).not.toBe("");
    expect(result.empty).toBe("");
    for (const className of Object.values(result)) expectCleanClassName(className);
  });

  test("设计变体（size / tone）与 ui-sdk state 字段（disabled / invalid）共用一套 variants", () => {
    const base = demoRecipe();
    const large = demoRecipe({ size: "lg" });
    expect(large.label).not.toBe(base.label);
    expect(extraClass(base.label, large.label).length).toBe(1);
    // 设计变体只改它写了样式的 slot（root 不变）。
    expect(large.root).toBe(base.root);
    // state 字段名同名传：`disabled: true` 只改 root。
    const disabled = demoRecipe({ disabled: true });
    expect(extraClass(base.root, disabled.root).length).toBe(1);
    expect(disabled.label).toBe(base.label);
    // `disabled: false` 与不传等价。
    expect(demoRecipe({ disabled: false }).root).toBe(base.root);
    // `invalid: true` 改 label（错误色）。
    expect(demoRecipe({ invalid: true }).label).not.toBe(base.label);
  });

  test("defaultVariants 生效：没传的变体按缺省值取", () => {
    expect(demoRecipe().label).toBe(demoRecipe({ size: "sm" }).label);
    expect(demoRecipe({}).label).toBe(demoRecipe({ size: "sm" }).label);
    // 显式传 `undefined` 也回落到缺省。
    expect(demoRecipe({ size: undefined }).label).toBe(demoRecipe({ size: "sm" }).label);
  });

  test("compoundVariants 生效：只在条件组合命中时追加，且按 slot 分开", () => {
    const plain = demoRecipe({ size: "lg" });
    const dangerOnly = demoRecipe({ size: "lg", tone: "danger" });
    const hit = demoRecipe({ size: "sm", tone: "danger" });
    // 命中（sm + danger）：root 多了 compound 的类（gap），description 也多了 compound 的类。
    expect(extraClass(plain.root, hit.root).length).toBe(1);
    expect(extraClass(plain.description, hit.description).length).toBe(1);
    // 未命中（lg + danger）：root / description 与只有 size 的结果一样（tone 只改 label）。
    expect(dangerOnly.root).toBe(plain.root);
    expect(dangerOnly.description).toBe(plain.description);
    // 条件按缺省值评估：不传 size（缺省 sm）+ danger 同样命中。
    expect(demoRecipe({ tone: "danger" }).root).toBe(hit.root);
    expect(demoRecipe({ tone: "danger" }).description).toBe(hit.description);
  });

  test("没有样式的 slot 在任何变体组合下都是空串", () => {
    expect(demoRecipe({ size: "lg", tone: "danger", disabled: true, invalid: true }).empty).toBe(
      "",
    );
  });

  test("类型层：只允许定义过的变体名与选项（拼错 / 没定义编译期红）", () => {
    // @ts-expect-error `size` 只有 sm / lg，没有 xl。
    const badSize = demoRecipe({ size: "xl" });
    // @ts-expect-error 没有定义过 `hover` 这个变体。
    const badVariant = demoRecipe({ hover: true });
    void badSize;
    void badVariant;
    expect(typeof badSize.label).toBe("string");
  });
});
