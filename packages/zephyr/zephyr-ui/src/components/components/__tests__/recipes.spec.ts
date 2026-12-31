// 判据：组件 recipe（`*.css.ts`）与 ui-sdk 的对应 —— 「vanilla-extract/recipes 和 ui-sdk 是完全对应的」。
//
//   · recipe 的 variants 键要么是 ui-sdk 对应 primitive 的 part state 字段（`disabled` / `pending` / `orientation` /
//     `invalid` …，boolean 变体写 `true` / `false`），要么是我们的设计变体（`size` / `variant` / `tone` / `intent`）；
//   · `slotsRecipe` 的 slot 名 ⊆ ui-sdk 该 primitive 的 slot 名（slot 名就是 ui-sdk 的 `data-slot` 名）；
//   · TSX 的类名走 `className={(state) => …}`（state 回调直接进 recipe），不自己拼状态选择器；
//   · 自有 `*.module.css` 只减不增（阶段 A 基线 64 → 62；阶段 B 归零）。
import { readdir, readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { parseRecipeSource } from "./support/recipes-source.ts";

/** 本包组件目录（`../` 相对本文件）。 */
const COMPONENTS = new URL("../", import.meta.url);

/** `@ui-sdk/core` 的 primitive 定义目录（`dist/components/`）。 */
const UI_SDK_COMPONENTS = new URL(
  "../../../../node_modules/@ui-sdk/core/dist/components/",
  import.meta.url,
);

/** 我们的设计变体词表（ui-sdk 是 headless，没有这些；组件 props 的受控词表）。 */
const DESIGN_VARIANTS = ["size", "variant", "tone", "intent"] as const;

/**
 * ui-sdk 各 primitive 的 part state 字段（从 `@ui-sdk/core/dist/components/<p>/<p>.d.ts` 的 `*State` 类型抄来；
 * 下面有测试对照 d.ts 防漂移）。boolean 变体在 recipe 里写 `true` / `false`（`BooleanMap` 自动接受）。
 */
const UI_SDK_STATE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  button: ["disabled", "pending", "error"],
  separator: ["orientation"],
  field: ["disabled", "required", "focused", "invalid", "valid", "message"],
};

/** 读一个 primitive 的 d.ts 与 js（缺文件就是 undefined）。 */
async function primitiveSources(name: string): Promise<{ dts: string; js: string }> {
  const dir = new URL(`${name}/`, UI_SDK_COMPONENTS);
  return {
    dts: await readFile(new URL(`${name}.d.ts`, dir), "utf8"),
    js: await readFile(new URL(`${name}.js`, dir), "utf8"),
  };
}

/** 从 d.ts 的 `*State` 类型里抽字段名。 */
function stateFieldsOf(dts: string): readonly string[] {
  const out = new Set<string>();
  // 只认导出的 `*State`（part state 的类型；primitive 内部的 `type State` 不是 part state）。
  for (const matched of dts.matchAll(/type \w+State = [^{]*\{([^}]*)\}/gu)) {
    for (const field of (matched[1] ?? "").matchAll(/^\s{4}(\w+)\??:/gmu)) {
      out.add(field[1] ?? "");
    }
  }
  return [...out];
}

/** 从 js 的 `slots: (slot) => ({ … })` 里抽 slot 名（顶层键）。 */
function slotsOfPrimitive(js: string): readonly string[] {
  const start = js.indexOf("slots: (slot) => ({");
  if (start < 0) return [];
  const open = js.indexOf("{", js.indexOf("(slot) =>", start));
  let depth = 0;
  let index = open;
  let end = -1;
  while (index < js.length) {
    const ch = js[index];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        end = index;
        break;
      }
    }
    index += 1;
  }
  if (end < 0) return [];
  const body = js.slice(open + 1, end);
  const slots = new Set<string>();
  let nesting = 0;
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    const top = /^(\w+):\s*slot\(/u.exec(trimmed);
    if (nesting === 0 && top !== null) slots.add(top[1] ?? "");
    for (const ch of line) {
      if (ch === "{") nesting += 1;
      else if (ch === "}") nesting -= 1;
    }
  }
  return [...slots];
}

/** 组件目录下的 `.css.ts` 文件名。 */
async function vanillaSourceNames(): Promise<readonly string[]> {
  return (await readdir(COMPONENTS, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".css.ts"))
    .map((entry) => entry.name)
    .sort();
}

/** `<Name>.css.ts` → ui-sdk primitive 名（`Button.extra.css.ts` → `button`、`Separator.css.ts` → `separator`）。 */
function primitiveOf(cssFile: string): string {
  const base = cssFile.replace(/\.css\.ts$/u, "");
  return (base.split(".")[0] ?? "").toLowerCase();
}

describe("recipe ↔ ui-sdk（variants 两层：设计变体 + ui-sdk state；slots = ui-sdk slot 名）", () => {
  test("ui-sdk state 字段表与 @ui-sdk/core 的 d.ts 一致（表是抄的，d.ts 变了在这里红）", async () => {
    for (const [primitive, fields] of Object.entries(UI_SDK_STATE_FIELDS)) {
      const { dts } = await primitiveSources(primitive);
      const declared = stateFieldsOf(dts);
      expect(declared.length, primitive).toBeGreaterThan(0);
      expect(
        fields.filter((field) => !declared.includes(field)),
        `${primitive} 的字段表过期`,
      ).toEqual([]);
      expect(
        declared.filter((field) => !fields.includes(field)),
        `${primitive} 的 d.ts 新增了 state 字段`,
      ).toEqual([]);
    }
  });

  test("每个组件 .css.ts 的 variants 键在 ui-sdk state 字段或设计变体词表里；slots ⊆ ui-sdk slot 名", async () => {
    const names = await vanillaSourceNames();
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const primitive = primitiveOf(name);
      const stateFields = UI_SDK_STATE_FIELDS[primitive];
      expect(stateFields, `${name} 对应的 ui-sdk primitive ${primitive} 没登记`).toBeDefined();
      const text = await readFile(new URL(name, COMPONENTS), "utf8");
      const info = parseRecipeSource(text);
      const allowed = [...(stateFields ?? []), ...DESIGN_VARIANTS];
      const groups = Object.keys(info.variants);
      expect(groups.length, `${name} 没有解析到 variants`).toBeGreaterThan(0);
      for (const group of groups) {
        expect(
          allowed.includes(group),
          `${name} 的变体 ${group} 既不是 ui-sdk ${primitive} 的 state 字段，也不是设计变体（${DESIGN_VARIANTS.join(" / ")}）`,
        ).toBe(true);
      }
      if (info.multiSlot) {
        const { js } = await primitiveSources(primitive);
        const slots = slotsOfPrimitive(js);
        expect(slots.length, `${primitive} 没解析到 slots`).toBeGreaterThan(0);
        expect(info.slots.length, `${name} 是 slotsRecipe 但没解析到 slots`).toBeGreaterThan(0);
        for (const slot of info.slots) {
          expect(
            slots.includes(slot),
            `${name} 的 slot ${slot} 不在 ui-sdk ${primitive} 的 slots 里`,
          ).toBe(true);
        }
      }
    }
  });

  test("组件 TSX 的类名走 state 回调（`className={(state) => …}`）：状态由 ui-sdk state 进 recipe", async () => {
    for (const name of await vanillaSourceNames()) {
      const tsx = name.startsWith("Button.") ? "Button.tsx" : name.replace(/\.css\.ts$/u, ".tsx");
      const text = await readFile(new URL(tsx, COMPONENTS), "utf8");
      expect(text, `${tsx} 没有用 className 的 state 回调`).toContain("className={(state) =>");
      // 样式来自同目录的 `.css.ts`（recipe），不 import 自有 `*.module.css`。
      expect(text, `${tsx} 又 import 了自有 .module.css`).not.toMatch(
        /from\s+["']\.\/[\w.-]+\.module\.css["']/u,
      );
    }
  });
});

describe("自有 *.module.css 只减不增", () => {
  test("阶段 A 基线 64 → 62（Field 与 Button.extra 已迁成 .css.ts）；阶段 B 目标 0", async () => {
    const names = (await readdir(COMPONENTS)).filter((name) => name.endsWith(".module.css")).sort();
    expect(names.length).toBeLessThanOrEqual(62);
    expect(names).not.toContain("Field.module.css");
    expect(names).not.toContain("Button.extra.module.css");
  });
});
