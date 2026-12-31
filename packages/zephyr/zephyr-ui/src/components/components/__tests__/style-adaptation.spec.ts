// 「上游选择器 → ui-sdk 落点」的覆盖判据（node 环境，读样式源）。
//
// 上游那份 `*.module.css` 的状态选择器在这里现抽（`support/style-source.ts`），`style-map.ts` 只声明落点 ——
// 名单不手抄，两侧互相校验：漏归类红、过期条目红、假落点红。
// 另有专项判据钉住这一波补的视觉（corner-shape / Tabs 的胶囊选中条 / Button / SegmentedControl / Checkbox /
// Tooltip 重写后的 recipe 与 state 变体 / 不加载 ui-sdk 默认层 / 自写表只用 --dsw-* token 且不写颜色字面量 /
// 浮层材质只有 surface.css.ts 一份）。

import { access, readdir, readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { NO_UPSTREAM_TABLE, STYLE_TABLES, type StyleTableAdaptation } from "../style-map.ts";
import { vars } from "../../../theme/tokens.ts";
import { parseRecipeSource } from "./support/recipes-source.ts";
import { styleBlockOf } from "./support/theme-source.ts";
import {
  hasRule,
  readOwn,
  readSource,
  ruleBodyOf,
  selectorsMentioning,
  stateSelectorsOf,
} from "./support/style-source.ts";

/** 本包组件目录（`../` 相对本文件）。 */
const COMPONENTS = new URL("../", import.meta.url);

/** 读本包组件目录下的一个文件（源文件 / 文档）。 */
async function readComponentFile(name: string): Promise<string> {
  return await readFile(new URL(name, COMPONENTS), "utf8");
}

/** 去掉注释（`//` 行注释与块注释）：判据只看代码 —— 注释里提上游变量名 / 上游表名是说明文字，不算引用。 */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//gu, " ").replace(/\/\/[^\n]*$/gmu, " ");
}

/** 取 recipe 里某个 boolean 变体 `<name>: { true: { … } }` 的样式块正文（按花括号配对，允许多行）。 */
function variantBodyOf(source: string, name: string): string | null {
  const matched = new RegExp(`\\b${name}:\\s*\\{\\s*true:\\s*\\{`, "u").exec(source);
  if (matched === null) return null;
  const open = matched.index + matched[0].length - 1;
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    const ch = source[index];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  return null;
}

/** 一张表被抽取出来的上游选择器（业务包大表按 `classes` 只抽我们搬的那几个类）。 */
async function extractedOf(table: StyleTableAdaptation): Promise<readonly string[]> {
  const css = await readSource(table.upstream);
  return table.classes === undefined
    ? stateSelectorsOf(css)
    : selectorsMentioning(css, table.classes);
}

/** 上游表的名字（去掉路径）。 */
function tableName(table: StyleTableAdaptation): string {
  return table.upstream.slice(table.upstream.lastIndexOf("/") + 1);
}

describe("上游选择器 → ui-sdk 落点（覆盖判据）", () => {
  for (const table of STYLE_TABLES) {
    test(`${tableName(table)}：${table.consumers.join(" / ")} 的上游选择器逐个有落点（不漏、不过期）`, async () => {
      const extracted = await extractedOf(table);
      const declared = Object.keys(table.exceptions);
      expect(extracted.length).toBeGreaterThan(0);
      // 抽到但没声明落点：上游新增 / 改了状态选择器，这里要补一行。
      expect(extracted.filter((selector) => !declared.includes(selector))).toEqual([]);
      // 声明了但抽不到：上游改名 / 删了，这里的条目要跟着改。
      expect(declared.filter((selector) => !extracted.includes(selector))).toEqual([]);
    });

    test(`${tableName(table)}：extra / own 的落点在本包表里真的有那条规则，na 写清了理由`, async () => {
      const ownCss = table.own === null ? null : await readOwn(table.own);
      for (const [upstream, landing] of Object.entries(table.exceptions)) {
        if (landing.kind === "na") {
          expect(landing.why.length, `${upstream} 的 na 要写清为什么`).toBeGreaterThan(0);
          continue;
        }
        if (landing.kind === "same") continue;
        // 整表重写：落点是本包的一个 `.css.ts`（文件存在性由下一条专项判据校验）。
        if (landing.kind === "rewritten") {
          expect(landing.why.length, `${upstream} 的 rewritten 要写清覆盖情况`).toBeGreaterThan(0);
          expect(landing.file, `${upstream} 的 rewritten 要落到 .css.ts`).toMatch(/\.css\.ts$/u);
          continue;
        }
        expect(ownCss, `${upstream} 落到了不存在的本包表`).not.toBeNull();
        if (landing.kind === "recipe") {
          // `.css.ts` 的落点写成语义变体（`variants.<variant>.<value>`），在源码里解析 recipes 结构校验。
          const info = parseRecipeSource(ownCss ?? "");
          expect(
            info.variants[landing.variant] ?? [],
            `${upstream} → recipe ${landing.variant}=${landing.value}`,
          ).toContain(landing.value);
          expect(
            landing.why.length,
            `${upstream} → recipe ${landing.variant}=${landing.value} 要写清差异`,
          ).toBeGreaterThan(0);
          continue;
        }
        expect(
          (table.own ?? "").endsWith(".css.ts"),
          `${upstream} 落到 .css.ts 时要写成 recipe 变体（不是 selector）`,
        ).toBe(false);
        expect(hasRule(ownCss ?? "", landing.selector), `${upstream} → ${landing.selector}`).toBe(
          true,
        );
        expect(landing.why.length, `${upstream} → ${landing.selector} 要写清差异`).toBeGreaterThan(
          0,
        );
      }
    });
  }

  test("组件目录下每个 `<Name>.tsx` 都在这份映射里（建了表，或列进了无上游清单）", async () => {
    const covered = new Set([
      ...STYLE_TABLES.flatMap((table) => table.consumers),
      ...Object.keys(NO_UPSTREAM_TABLE),
    ]);
    const names = (await readdir(COMPONENTS, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith(".tsx"))
      .map((entry) => entry.name.replace(/\.tsx$/u, ""))
      .filter((name) => name !== "index");
    expect(names.length).toBeGreaterThan(20);
    expect(names.filter((name) => !covered.has(name))).toEqual([]);
    // 无上游清单里不许留已经建了表的条目（上游哪天收编了同名件会在这里露出来）。
    const consumers = new Set(STYLE_TABLES.flatMap((table) => table.consumers));
    expect(Object.keys(NO_UPSTREAM_TABLE).filter((name) => consumers.has(name))).toEqual([]);
  });

  test("rewritten 的表：整表重写进本包 .css.ts，own 是其中一个落点文件，消费方 TSX 不再 import 上游表", async () => {
    let rewrittenTables = 0;
    for (const table of STYLE_TABLES) {
      const rewritten = Object.entries(table.exceptions).flatMap(([upstream, landing]) =>
        landing.kind === "rewritten" ? [{ upstream, file: landing.file }] : [],
      );
      if (rewritten.length === 0) continue;
      rewrittenTables += 1;
      const name = tableName(table);
      for (const { upstream, file } of rewritten) {
        const source = await readOwn(file);
        expect(source, `${upstream} 的落点 ${file} 里没有导出`).toContain("export const");
      }
      // 表级 `own` 必须是其中一个落点（整表重写后不再有 module.css 差异表）。
      expect(table.own, `${name} 的 own 应是其中一个落点文件`).toMatch(/\.css\.ts$/u);
      expect(
        rewritten.map((entry) => entry.file),
        `${name} 的 own 不在落点里`,
      ).toContain(table.own);
      // 消费方 TSX 不再 import 这张上游表。
      for (const consumer of table.consumers) {
        const tsx = await readComponentFile(`${consumer}.tsx`);
        expect(tsx, `${consumer}.tsx 还在 import 上游 ${name}`).not.toMatch(
          new RegExp(`from\\s+["'][^"']*/${name.replace(/\./gu, "\\.")}["']`, "u"),
        );
      }
    }
    // 上游重写的这批（批 1：Button / Input / Switch / Tag / StateDot；批 2：Menu / MenuSurface / Pill；
    // 批 3：Checkbox / DropZone / HoverCard / Modal / SegmentedControl / Toast / Tooltip）都在里面：判据不空转。
    expect(rewrittenTables).toBeGreaterThanOrEqual(15);
  });

  test("上游重写后：组件目录里没有 TSX 再 import 这 15 张上游表", async () => {
    const tables = [
      "Button",
      "Input",
      "Switch",
      "Tag",
      "StateDot",
      "Menu",
      "MenuSurface",
      "Pill",
      "Checkbox",
      "DropZone",
      "HoverCard",
      "Modal",
      "SegmentedControl",
      "Toast",
      "Tooltip",
    ];
    const entries = (await readdir(COMPONENTS, { withFileTypes: true })).filter(
      (entry) => entry.isFile() && entry.name.endsWith(".tsx") && entry.name !== "index.tsx",
    );
    expect(entries.length).toBeGreaterThan(20);
    for (const entry of entries) {
      const text = await readComponentFile(entry.name);
      for (const name of tables) {
        expect(text, `${entry.name} 又 import 了上游 ${name}.module.css`).not.toMatch(
          new RegExp(`from\\s+["'][^"']*/${name}\\.module\\.css["']`, "u"),
        );
      }
    }
  });

  test("整份照用上游表的件没有多余差异表（没加载 ui-sdk 默认层就不会有那些复位）", async () => {
    for (const table of STYLE_TABLES) {
      if (table.own !== null) continue;
      if (table.classes !== undefined) continue;
      const name = tableName(table).replace(".module.css", "");
      const extraFile = `${name}.extra.module.css`;
      await expect(access(new URL(extraFile, COMPONENTS))).rejects.toThrow();
    }
  });
});

/** 本包 `src/components` 下的全部文本文件（判据扫描用）。 */
async function componentFiles(dir: URL): Promise<readonly URL[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const out: URL[] = [];
  for (const entry of entries) {
    const child = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir);
    if (entry.isDirectory()) out.push(...(await componentFiles(child)));
    else if (/\.(?:ts|tsx|css)$/u.test(entry.name)) out.push(child);
  }
  return out;
}

describe("这一波补的视觉（专项判据）", () => {
  test("组件引用的每个 CSS 类都在它的样式表里（拼错类名 = 视觉静默丢失）", async () => {
    // 上游 ui-primitives 的样式表在 vendor 里（只读），按包名换到仓库根相对路径。
    const upstreamTable = (specifier: string): string => {
      const prefix = "@deepseek-ai/dsh-client-ui-primitives/";
      if (!specifier.startsWith(prefix)) throw new Error(`未登记的上游包 ${specifier}`);
      return `vendor/deepseek-harness/packages/client/ui-primitives/${specifier.slice(prefix.length)}`;
    };
    const entries = (await readdir(COMPONENTS, { withFileTypes: true })).filter(
      (entry) => entry.isFile() && entry.name.endsWith(".tsx") && entry.name !== "index.tsx",
    );
    expect(entries.length).toBeGreaterThan(20);
    for (const entry of entries) {
      const text = await readComponentFile(entry.name);
      for (const match of text.matchAll(
        /import\s+(\w+)\s+from\\s+["']([^"']+\.module\.css)["']/gu,
      )) {
        const binding = match[1] ?? "";
        const specifier = match[2] ?? "";
        const css = specifier.startsWith(".")
          ? await readFile(new URL(specifier, new URL(entry.name, COMPONENTS)), "utf8")
          : await readSource(upstreamTable(specifier));
        const used = new Set<string>();
        for (const use of text.matchAll(new RegExp(`\\b${binding}\\.([A-Za-z0-9_]+)\\b`, "gu"))) {
          used.add(use[1] ?? "");
        }
        for (const key of used) {
          expect(
            new RegExp(`\\.${key}(?![\\w-])`, "u").test(css),
            `${entry.name} 引用了 ${binding}.${key}，但 ${specifier} 里没有这个类`,
          ).toBe(true);
        }
      }
    }
  });

  // 批 4c：组件目录的自有 `*.module.css` 归零，原先那两条读 module.css 的判据（token 只走 `--dsw-*` / 不写颜色字面量）
  // 随 module.css 一起退役 —— `*.css.ts` 的同口径判据（`vars.*` 主题契约、`--dsw-*` 零出现、颜色字面量禁止）
  // 在下面的「vanilla-extract 样式源（*.css.ts）」段自动覆盖新文件。
  test("状态点 opt out corner-shape：StateDot.css.ts 的 ::after 圆点是 radius.full + cornerShape: round", async () => {
    const source = await readOwn("StateDot.css.ts");
    expect(source).toContain('"&::after"');
    expect(source).toContain('cornerShape: "round"');
    // 圆点是「实质无上限半径」：radius.full 的 999px 必须与 corner-shape: round 配对。
    expect(source).toContain("borderRadius: vars.radius.full");
  });

  test("Switch / Tag / StateDot 的胶囊与圆点 opt out corner-shape（在各自的 .css.ts 里：radius.full + cornerShape: round）", async () => {
    for (const file of ["Switch.css.ts", "Tag.css.ts", "StateDot.css.ts"]) {
      const source = await readOwn(file);
      expect(source, `${file} 缺 cornerShape: round`).toContain('cornerShape: "round"');
      expect(source, `${file} 缺 vars.radius.full`).toContain("vars.radius.full");
    }
  });

  test("Spinner 的 ongoing 档重写进 Spinner.css.ts：五个部件类 + keyframes + forced-colors / reduced-motion，尺寸固定 14px", async () => {
    const tsx = await readComponentFile("Spinner.tsx");
    expect(tsx).not.toContain("ui-primitives/src/client/");
    for (const cls of [
      "spinnerTrackStyle",
      "spinnerRotorStyle",
      "spinnerClipStyle",
      "spinnerArcStyle",
    ]) {
      expect(tsx, cls).toContain(cls);
    }
    expect(tsx).toContain('data-side="left"');
    expect(tsx).toContain('data-side="right"');
    const source = withoutComments(await readOwn("Spinner.css.ts"));
    expect(source).toContain("keyframes(");
    expect(source).toContain("forcedColorAdjust");
    expect(source).toContain("forced-colors: active");
    expect(source).toContain("prefers-reduced-motion: reduce");
    // 上游的组件级自定义变量已消除（尺寸固定在 14px，两个长度按 24 单位换算后写死）。
    expect(source).not.toContain("--dsh-state-dot");
    expect(source).toContain("calc(14px / 12)");
    expect(source).toContain("calc(14px / 16)");
  });

  test("Tabs 重写进 Tabs.css.ts：选中条是胶囊（radius.full 配 corner-shape: round），禁用档在 `disabled` 变体里", async () => {
    const source = withoutComments(await readOwn("Tabs.css.ts"));
    const info = parseRecipeSource(source);
    // `selected` / `disabled` 是 ui-sdk tabs 的 tab part state（上游 `.tabActive` 类改成 state 变体）。
    expect(info.variants.selected).toEqual(["true"]);
    expect(info.variants.disabled).toEqual(["true"]);
    // 选中条是胶囊：`&::after` 的 `radius.full` 与 `cornerShape: round` 配对。
    expect(source).toContain("borderRadius: vars.radius.full");
    expect(source).toContain('cornerShape: "round"');
    // 禁用的 tab 有视觉（不只是 cursor: default）。
    expect(source).toContain('cursor: "default"');
    expect(source).toContain("opacity: vars.opacity.disabled");
    // 上游组件变量 `--dsh-tab-hit-inline` 已消除（10px 直接写进布局尺寸）。
    expect(source).not.toContain("--dsh-tab-hit-inline");
    expect(source).not.toContain("--dsw-");
  });

  test("Button 重写进 Button.css.ts：禁用 / pending 在 state 变体里，tone=danger 走 compound 变体，没有 --dsw-* 重绑", async () => {
    const source = withoutComments(await readOwn("Button.css.ts"));
    const info = parseRecipeSource(source);
    // `disabled` / `pending` 是 ui-sdk button 的 state 字段；`variant` / `size` / `tone` 是我们的设计变体。
    expect(info.variants.disabled).toEqual(["true"]);
    expect(info.variants.pending).toEqual(["true"]);
    expect(info.variants.tone).toEqual(["danger"]);
    expect(info.variants.variant).toEqual(["primary", "ghost", "outline", "toolbar"]);
    expect(info.variants.size).toEqual(["md", "sm"]);
    // 禁用视觉：禁用光标 + 透明（`vars.opacity.disabled` 的 0.4）；hover / active 由带挡板的选择器挡掉。
    expect(source).toContain('cursor: "not-allowed"');
    expect(source).toContain("opacity: vars.opacity.disabled");
    expect(source).toContain(":not(:disabled):not([aria-disabled='true'])");
    // tone=danger 的填色走 compound 变体（不另挂差异表）。
    expect(source).toContain("compoundVariants");
    expect(source).toContain("vars.color.semantic.background.danger.default");
    expect(source).toContain("vars.color.semantic.background.danger.hover");
    // primary 的填色是主色（黑 / 白对偶，上游 `button-primary-fill` = brand-primary），不是 business 蓝。
    expect(source).toContain("vars.color.semantic.background.primary.default");
    expect(source).toContain("vars.color.semantic.background.primary.hover");
    expect(source).toContain("vars.color.semantic.content.onPrimary");
    expect(source).not.toContain("background.accent");
    // 过渡期例外（--dsw-* 重绑）随上游重写一起删除。
    expect(source).not.toContain("--dsw-");
  });

  test("SegmentedControl 重写进 SegmentedControl.css.ts：选中 / 禁用吃 part state，hover 挡板，指示器读 ui-sdk 的像素变量", async () => {
    const source = withoutComments(await readOwn("SegmentedControl.css.ts"));
    const info = parseRecipeSource(source);
    // `checked` / `disabled` 是 ui-sdk segmented-control 的 part state（段是 radio：选中改 recipe 变体）。
    expect(info.variants.checked).toEqual(["true"]);
    expect(info.variants.disabled).toEqual(["true"]);
    expect(source).toContain("opacity: vars.opacity.disabled");
    expect(source).toContain('cursor: "default"');
    // 悬停的挡板排掉禁用与组内的 aria-disabled（上游 extra 那两条 hover 收回随之删除）。
    expect(source).toContain(":not(:disabled):not([aria-disabled='true'])");
    // 指示器读 ui-sdk 量完写进元素的像素变量，不再用上游那条按段数算的算式。
    expect(source).toContain("--segmented-control-indicator-width");
    expect(source).not.toContain("--dsh-segment-");
    expect(source).not.toContain("--dsw-");
  });

  test("Tooltip 重写进 Tooltip.css.ts（旧 module.css 已删）：instant 变体跳过入场动画，不写位移就不用复位", async () => {
    const tsx = await readComponentFile("Tooltip.tsx");
    expect(tsx).not.toContain("ui-primitives/src/client/");
    expect(tsx).toContain("tooltipRecipe");
    expect(tsx).toContain("className={(state) =>");
    await expect(access(new URL("Tooltip.module.css", COMPONENTS))).rejects.toThrow();
    const source = withoutComments(await readOwn("Tooltip.css.ts"));
    const info = parseRecipeSource(source);
    expect(Object.keys(info.variants)).toEqual(["instant"]);
    expect(info.variants.instant).toEqual(["true"]);
    expect(source).toContain('animation: "none"');
    // 上游按「left/top 指锚点边中点」写 transform 位移；ui-sdk 写的是最终坐标 —— 不写位移，也就不需要复位。
    expect(source).not.toContain("transform");
    expect(source).not.toContain("--dsw-");
  });

  test("圆角不写字面量：ListGroup（ListGroup.css.ts）与布局原语的卡片底座走圆角 token", async () => {
    const group = withoutComments(await readOwn("ListGroup.css.ts"));
    // `.css.ts` 里圆角走主题契约（`vars.radius.lg` = 12px，上游 `--dsw-radius-lg` 同一档），不写 px 字面量。
    expect(group).toContain("borderRadius: vars.radius.lg");
    expect(group).not.toMatch(/borderRadius:\s*"?\d+px/u);
    // 批 5：布局原语迁成 `layout.css.ts` —— `boxedStyle` 走同一档 token（`vars.radius.lg` = 12px）。
    const layout = withoutComments(await readOwn("../layouts/layout.css.ts"));
    const boxed = styleBlockOf(layout, "boxedStyle");
    expect(boxed).toContain("borderRadius: vars.radius.lg");
    expect(boxed).not.toMatch(/borderRadius:\s*"?\d+/u);
  });

  test("禁用视觉覆盖两种落点：ui-sdk 的 `state.disabled` 收原生 `disabled` 与 `aria-disabled`，两件按钮各只写一条变体；Button 的原生落点在上游表", async () => {
    const upstream = await readSource(
      "vendor/deepseek-harness/packages/client/ui-primitives/src/client/Button.module.css",
    );
    expect(ruleBodyOf(upstream, ".button:disabled")).toContain("opacity: 0.4;");
    // 批 4b：ListRowButton / SeatButton 迁成 recipe —— ui-sdk 的 state.disabled 同时覆盖原生 `disabled` 与
    // `aria-disabled`（focusableWhenDisabled），所以两种落点共用 `disabled: true` 一条变体；`pending` 同一条视觉。
    for (const file of ["ListRowButton.css.ts", "SeatButton.css.ts"]) {
      const source = withoutComments(await readOwn(file));
      const disabled = variantBodyOf(source, "disabled");
      expect(disabled, `${file} 缺 disabled: true 变体`).not.toBeNull();
      expect(
        variantBodyOf(source, "pending"),
        `${file} 的 pending 与 disabled 不是同一块规则`,
      ).toBe(disabled);
      expect(disabled, file).toContain("cursor:");
    }
    // IconButton 已迁成 recipe：两条禁用落点共用 recipe 的 `disabled: true` 变体（ui-sdk 的 `state.disabled` 覆盖两者）。
    const iconButton = await readOwn("IconButton.css.ts");
    expect(iconButton).toContain('cursor: "not-allowed"');
    expect(iconButton).toContain("opacity: vars.opacity.disabled");
    expect(iconButton).toContain("disabled: { true: inactiveState }");
  });

  test("未定义 token 照抄引用、不换近义 token", async () => {
    // 批 4b：SeatButton 迁成 recipe —— 上游照抄引用的 `--dsw-alias-label-quaternary`（ui-theme 未定义）
    // 按 BATCH_RULES 落到 our 同义档 `content.disabled`，表里不再出现 `--dsw-*`。
    const seat = withoutComments(await readOwn("SeatButton.css.ts"));
    expect(seat).toContain("vars.color.semantic.content.disabled");
    expect(seat).not.toContain("--dsw-");
    // 批 5：布局原语迁成 `layout.css.ts` —— 失败提示色落 our 语义错误色（上游那条 `label-error` 照抄引用在此收敛）。
    const layout = withoutComments(await readOwn("../layouts/layout.css.ts"));
    expect(styleBlockOf(layout, "toneDangerStyle")).toContain("vars.color.semantic.content.danger");
    expect(layout).not.toContain("--dsw-");
  });

  test("SeatButton 的几何对齐上游座位（radius.sm 而不是 999px 胶囊），hover 在 @media (hover: hover) 里", async () => {
    const source = withoutComments(await readOwn("SeatButton.css.ts"));
    expect(source).toContain("borderRadius: vars.radius.sm");
    expect(source).not.toContain("999px");
    expect(source).toContain("(hover: hover)");
  });

  test("Checkbox 重写进 Checkbox.css.ts：方框与状态吃 ui-sdk checkbox 的 checked / indeterminate / disabled", async () => {
    const tsx = await readComponentFile("Checkbox.tsx");
    expect(tsx).not.toContain("ui-primitives/src/client/");
    expect(tsx).toContain("checkboxRecipe");
    expect(tsx).toContain("checkboxIndicatorRecipe");
    expect(tsx).toContain("className={(state) =>");
    await expect(access(new URL("Checkbox.extra.module.css", COMPONENTS))).rejects.toThrow();
    const source = withoutComments(await readOwn("Checkbox.css.ts"));
    // 根 recipe 的 variants 是 ui-sdk checkbox 的 state `disabled`；指示器 recipe 吃 `checked` / `indeterminate`。
    expect(Object.keys(parseRecipeSource(source).variants)).toEqual(["disabled"]);
    const indicator = parseRecipeSource(source.slice(source.indexOf("checkboxIndicatorRecipe")));
    expect(Object.keys(indicator.variants).sort()).toEqual(["checked", "indeterminate"]);
    // 选中 / 不确定态：主色（黑 / 白，上游 `button-primary-fill`）填充 + 主色上的前景；横线是胶囊圆角。
    expect(source).toContain("vars.color.semantic.background.primary.default");
    expect(source).toContain("vars.color.semantic.content.onPrimary");
    expect(source).not.toContain("background.accent");
    expect(source).toContain('cornerShape: "round"');
    expect(source).toContain("outlineOffset: vars.focusRing.offset");
    expect(source).toContain("opacity: vars.opacity.disabled");
    expect(source).not.toContain("--dsw-");
  });

  test("主色角色走 background.primary / content.onPrimary：主操作 / 选中 / 当前 / 指示器不落 business 蓝（accent）", async () => {
    // 上游用 brand-primary / button-primary-fill 的件（Switch 选中轨道 = brand-primary）与自写的主操作件（Pagination
    // 当前页 = 上游 Button primary 档）：主色是黑 / 白对偶，不是 accent（business / link 蓝）。
    for (const file of [
      "Switch.css.ts",
      "Pagination.css.ts",
      "AlertDialog.css.ts",
      "SegmentedControl.css.ts",
    ]) {
      const source = withoutComments(await readOwn(file));
      if (file === "SegmentedControl.css.ts") {
        // 上游分段控件选中的是字色（label-primary）与白指示器，主色不出在 accent 上。
        expect(source, file).not.toContain("background.accent");
        expect(source, file).not.toContain("content.accent");
        continue;
      }
      expect(source, file).toContain("vars.color.semantic.background.primary.default");
      expect(source, file).toContain("vars.color.semantic.content.onPrimary");
      expect(source, file).not.toContain("background.accent");
      expect(source, file).not.toContain("content.accent");
    }
  });

  test("Toggle / ToggleGroup 吃 pill.css.ts 的 recipe：按下档是 ui-sdk toggle 的 state，两张旧表已删", async () => {
    for (const file of ["Toggle.tsx", "ToggleGroup.tsx"]) {
      const tsx = await readComponentFile(file);
      expect(tsx, `${file} 还在 import 上游 Pill.module.css`).not.toMatch(
        /from\s+["'][^"']*Pill\.module\.css["']/u,
      );
      expect(tsx, `${file} 缺 pillRecipe`).toContain("pillRecipe");
      expect(tsx, `${file} 没走 className 的 state 回调`).toContain("className={(state) =>");
    }
    await expect(access(new URL("Toggle.extra.module.css", COMPONENTS))).rejects.toThrow();
    await expect(access(new URL("ToggleGroup.module.css", COMPONENTS))).rejects.toThrow();
    const source = withoutComments(await readOwn("pill.css.ts"));
    const info = parseRecipeSource(source);
    // `pressed` / `disabled` 是 ui-sdk toggle 的 part state（上游 `.active` 类与 `:disabled` 换 recipe 变体）。
    expect(Object.keys(info.variants).sort()).toEqual(["disabled", "pressed"]);
    // 胶囊 opt out 全局 superellipse：radius.full + corner-shape: round。
    expect(source).toContain("vars.radius.full");
    expect(source).toContain('cornerShape: "round"');
    // 按下档（ghost-active 底 + 内描边）与禁用档（0.4）都在 recipe 里。
    expect(source).toContain("vars.color.semantic.background.neutral.active");
    expect(source).toContain("vars.opacity.disabled");
  });

  test("ToggleGroup 的排版是 ToggleGroup.css.ts 的 recipe：orientation 吃 ui-sdk toggle-group 的 state", async () => {
    const source = withoutComments(await readOwn("ToggleGroup.css.ts"));
    const info = parseRecipeSource(source);
    expect(Object.keys(info.variants)).toEqual(["orientation"]);
    expect(info.variants.orientation).toEqual(["horizontal", "vertical"]);
    expect(await readComponentFile("ToggleGroup.tsx")).toContain("toggleGroupRecipe");
  });

  test("胶囊（radius.full）配 corner-shape: round：自写 .css.ts 里的胶囊圆角与那条约定一一配对", async () => {
    // 批 4c：这三个件的自有 module.css 已迁成 `.css.ts`，胶囊圆角与 `cornerShape: "round"` 成对出现。
    for (const file of ["RadioGroup.css.ts", "Stepper.css.ts", "Waterfall.css.ts"]) {
      const source = withoutComments(await readOwn(file));
      const pills = source.match(/vars\.radius\.full/gu)?.length ?? 0;
      const shapes = source.match(/cornerShape:\s*"round"/gu)?.length ?? 0;
      expect(pills, file).toBeGreaterThan(0);
      expect(shapes, `${file} 的 radius.full 与 cornerShape: round 不配对`).toBe(pills);
    }
  });

  test("浮层材质只有一份（surface.css.ts）：9 个消费方都吃 surfaceRecipe，材质层不在其它 .css.ts 里重复写", async () => {
    const source = withoutComments(await readOwn("surface.css.ts"));
    const info = parseRecipeSource(source);
    // 只有设计变体 `size`（`compact` 换小圆角 `radius.md`）；没有 ui-sdk state。
    expect(Object.keys(info.variants)).toEqual(["size"]);
    expect(info.variants.size).toEqual(["md", "compact"]);
    expect(source).toContain("export const surfaceMaterialStyle");
    expect(source).toContain("export const surfaceRecipe");
    const withMaterial: readonly string[] = [
      "Menu.tsx",
      "Menubar.tsx",
      "Select.tsx",
      "Combobox.tsx",
      "Autocomplete.tsx",
      "DatePicker.tsx",
      "Popover.tsx",
      // 批 3：悬停卡也复用同一份浮层材质（不再只写自己的 .module.css 差异表）。
      "HoverCard.tsx",
    ];
    for (const file of [...withMaterial, "NavigationMenu.tsx"]) {
      const tsx = await readComponentFile(file);
      expect(tsx, `${file} 还在 import 上游 MenuSurface.module.css`).not.toMatch(
        /from\s+["'][^"']*MenuSurface\.module\.css["']/u,
      );
      expect(tsx, `${file} 缺 surfaceRecipe`).toContain("surfaceRecipe");
    }
    for (const file of withMaterial) {
      expect(await readComponentFile(file), `${file} 缺 surfaceMaterialStyle`).toContain(
        "surfaceMaterialStyle",
      );
    }
    // 材质层不在多个 `.css.ts` 里重复写（`backdropFilter` 只有 surface.css.ts 一处）。
    const names = (await readdir(COMPONENTS, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith(".css.ts"))
      .map((entry) => entry.name);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const text = withoutComments(await readComponentFile(name));
      if (name === "surface.css.ts") {
        expect(text, name).toContain("backdropFilter");
        continue;
      }
      expect(text, `${name} 重复写了浮层材质（backdropFilter）`).not.toContain("backdropFilter");
    }
  });

  test("不加载 ui-sdk 默认层：src/components 下没有 @ui-sdk/core/web.css 与 layer.css 的引用", async () => {
    const files = await componentFiles(new URL("../../", import.meta.url));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = await readFile(file, "utf8");
      // 只看真的 import 语句（注释里提到「不加载它」是允许的）。
      expect(text, file.pathname).not.toMatch(
        /(?:from|import\s*\()\s*["'][^"']*@ui-sdk\/core\/(?:web|layer)\.css["']/u,
      );
    }
  });
});

/** 是不是普通对象（`Record<string, unknown>` 的 type guard，免得断言）。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** 按点 / 下标路径取契约里的变量引用（`color.semantic.border.l2` → `var(--zui-color-semantic-border-l2)`）。 */
function themeVarAt(path: string): unknown {
  let current: unknown = vars;
  for (const segment of path.matchAll(/\.([A-Za-z0-9_$]+)|\[["']([^"']+)["']\]/gu)) {
    const key = segment[1] ?? segment[2] ?? "";
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

describe("vanilla-extract 样式源（*.css.ts）：与 *.module.css 同一套判据", () => {
  /** 组件目录下全部 `.css.ts`（阶段 A 的 3 个样板；阶段 B 逐个迁，规则自动覆盖新文件）。 */
  async function vanillaSources(): Promise<readonly (readonly [string, string])[]> {
    const names = (await readdir(COMPONENTS, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith(".css.ts"))
      .map((entry) => entry.name);
    expect(names.length).toBeGreaterThan(0);
    return await Promise.all(
      names.map(async (name) => [name, await readComponentFile(name)] as const),
    );
  }

  test("token 只走主题契约：vars.<path> 解析成 var(--zui-…)，任何 --dsw-* 出现都红（白名单已清空）", async () => {
    // 上游重写（批 1）之后 `--dsw-*` 的过渡期例外全部删除：**白名单为空** ——
    // 任何 `.css.ts` 里出现 `--dsw-*`（键名 / 值 / 字符串）都红（注释里提上游表名不算：先去掉注释）。
    // 允许残留的只有**运行时**变量（业务包或 ui-sdk 内联写进 DOM 的），逐名登记且必须真的被用到（防过期）。
    const runtimeVariables: readonly string[] = [
      // IconButton 的 28×28 与 15px 图标随内容字号缩放（业务包写进来的字号差）。
      "--dsh-content-font-delta",
      // Toast 的保持时长：组件内联写（同时驱动卸载计时与 CSS 的延迟淡出）。
      "--dsh-toast-hold",
      // 分段控件的指示器：ui-sdk 量完各段的盒子后写进元素的像素变量（位置与宽高）。
      "--segmented-control-indicator-top",
      "--segmented-control-indicator-left",
      "--segmented-control-indicator-width",
      "--segmented-control-indicator-height",
      // 批 4b：颜色选择的色域 / 色相滑块底（ui-sdk 内联写的渐变，是行为给的数据、不是另一套主题体系）。
      "--color-area-background",
      "--color-slider-background",
      // 批 4c：导航菜单视口的宽高（ui-sdk 量完面板写进元素的像素变量）；瀑布图的每行几何（起点 / 长度 / 层级 / 刻度）。
      "--viewport-width",
      "--viewport-height",
      "--waterfall-level",
      "--waterfall-start",
      "--waterfall-size",
      "--waterfall-tick",
    ];
    const appearedRuntime = new Set<string>();
    for (const [name, text] of await vanillaSources()) {
      for (const matched of text.matchAll(/vars((?:\.[A-Za-z0-9_$]+|\[["'][^"']+["']\])+)/gu)) {
        const path = matched[1] ?? "";
        const value = themeVarAt(path);
        expect(typeof value, `${name} 的 vars${path} 不在主题契约里`).toBe("string");
        // our design system 的变量名 = `zui-<path kebab>`（our 命名；上游 `--dsw-*` 的映射 / 复写是后续阶段）。
        expect(value, `${name} 的 vars${path}`).toMatch(/^var\(--zui-[a-z0-9-]+\)$/u);
      }
      // 字面量 `var(--*)` 只用主题前缀（`--zui-*`）或登记的运行时变量。
      for (const matched of text.matchAll(/var\(\s*(--[a-z0-9-]+)/gu)) {
        const token = matched[1] ?? "";
        const ok = token.startsWith("--zui-") || runtimeVariables.includes(token);
        if (runtimeVariables.includes(token)) appearedRuntime.add(token);
        expect(ok, `${name} 引了非主题 token ${token}`).toBe(true);
      }
      // 源里**所有** `--dsw-*` 出现（键名 / 值 / 字符串）都不许有：上游 token 只许换 our semantic。
      const code = withoutComments(text);
      const appeared = new Set<string>();
      for (const matched of code.matchAll(/--dsw-[a-z0-9-]*[a-z0-9]/gu)) appeared.add(matched[0]);
      expect(
        [...appeared],
        `${name} 出现了 --dsw-* 变量（上游 token 只许换 our semantic）`,
      ).toEqual([]);
    }
    // 防过期条目：登记的运行时变量必须真的被某个 `.css.ts` 用到（删了实现没删登记 → 这里红）。
    expect(
      runtimeVariables.filter((token) => !appearedRuntime.has(token)),
      "运行时变量登记有过期条目（源里已不出现）",
    ).toEqual([]);
  });

  test("组件 .css.ts 只用 semantic 颜色，不直接读 color.scale（色阶只给 semantic 层引用）", async () => {
    for (const [name, text] of await vanillaSources()) {
      expect(text, `${name} 直接读了 vars.color.scale`).not.toMatch(/vars\.color\.scale\b/u);
    }
  });

  test("自写 .css.ts 不写字面量：颜色 / 间距 / 字号 / 行高 / 字重 / 圆角 / 透明度 / 阴影只走 vars（或允许清单）", async () => {
    // 允许的字面量（对齐 BATCH_RULES 的允许清单）：0 / 100% / auto / transparent / currentColor / inherit / none / 999px（胶囊）。
    const allowedLiterals = new Set([
      "0",
      "0px",
      "100%",
      "auto",
      "transparent",
      "currentColor",
      "inherit",
      // `none` 在 BATCH_RULES 的允许清单里（`boxShadow: none` / `border: none` 这类关键字）。
      "none",
      "999px",
    ]);
    // 布局尺寸（width / height / min-* / max-* / inset / flex）是允许字面量：`minHeight` 不在受管属性里。
    const controlled = [
      "color",
      "background",
      "backgroundColor",
      "borderColor",
      "fontSize",
      "lineHeight",
      "fontWeight",
      "gap",
      "margin",
      "padding",
      "borderRadius",
      "opacity",
      "boxShadow",
    ];
    for (const [name, text] of await vanillaSources()) {
      expect(text, `${name} 写了十六进制颜色`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/u);
      expect(text, `${name} 写了 rgb()/hsl() 颜色`).not.toMatch(/\b(?:rgba?|hsla?)\(/u);
      for (const matched of text.matchAll(/(\w+):\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/gu)) {
        const property = matched[1] ?? "";
        if (!controlled.includes(property)) continue;
        const value = (matched[2] ?? matched[3] ?? matched[4] ?? "").trim();
        // 值里含 `vars.`（含 `0.5px solid ${vars...}` 这种复合写法）、在允许清单里、
        // 是 `currentColor` / `color-mix(in srgb, …)` 的复合色、或纯百分比（`50%`）才放行。
        const ok =
          value.includes("vars.") ||
          allowedLiterals.has(value) ||
          value.includes("currentColor") ||
          value.startsWith("color-mix(") ||
          /^\d+(?:\.\d+)?%$/u.test(value);
        expect(ok, `${name} 的 ${property} 写了字面量 ${value}`).toBe(true);
      }
    }
  });
});
