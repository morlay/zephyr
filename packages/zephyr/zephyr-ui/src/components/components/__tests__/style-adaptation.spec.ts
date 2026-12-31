// 「上游选择器 → ui-sdk 落点」的覆盖判据（node 环境，读样式源）。
//
// 上游那份 `*.module.css` 的状态选择器在这里现抽（`support/style-source.ts`），`style-map.ts` 只声明落点 ——
// 名单不手抄，两侧互相校验：漏归类红、过期条目红、假落点红。
// 另有专项判据钉住这一波补的视觉（corner-shape / Tabs 的胶囊选中条 / Button 与 SegmentedControl 的
// 禁用与 hover 落点 / Tooltip 吃上游表 + transform 复位 / 不加载 ui-sdk 默认层 / 自写表只用 --dsw-*
// token 且不写颜色字面量 / 浮层材质复用的 MenuSurface 类在上游表里存在）。

import { access, readdir, readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { NO_UPSTREAM_TABLE, STYLE_TABLES, type StyleTableAdaptation } from "../style-map.ts";
import { vars } from "../../../theme/tokens.ts";
import { parseRecipeSource } from "./support/recipes-source.ts";
import {
  hasRule,
  readOwn,
  readSource,
  ruleBodyOf,
  selectorsMentioning,
  selectorsOf,
  stateSelectorsOf,
} from "./support/style-source.ts";

/** 本包组件目录（`../` 相对本文件）。 */
const COMPONENTS = new URL("../", import.meta.url);

/** 读本包组件目录下的一个文件（源文件 / 文档）。 */
async function readComponentFile(name: string): Promise<string> {
  return await readFile(new URL(name, COMPONENTS), "utf8");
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
        /import\s+(\w+)\s+from\s+["']([^"']+\.module\.css)["']/gu,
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

  test("状态点与胶囊 opt out corner-shape：本包 StateDot 的 ::after 有 corner-shape: round", async () => {
    const css = await readOwn("StateDot.module.css");
    const rule = ruleBodyOf(css, ".dot::after");
    expect(rule).not.toBeNull();
    expect(rule).toContain("corner-shape: round;");
  });

  test("吃上游表的 Switch / Tag / StateDot 自带 corner-shape: round（上游表里就有那一对声明）", async () => {
    for (const name of ["Switch.module.css", "Tag.module.css", "StateDot.module.css"]) {
      const css = await readSource(
        `vendor/deepseek-harness/packages/client/ui-primitives/src/client/${name}`,
      );
      expect(css, name).toContain("corner-shape: round;");
    }
  });

  test("Spinner 吃上游 StateDot 表的 ongoing 档：DOM 五件 + 本包只补尺寸变量（不再自写 28px 环）", async () => {
    const tsx = await readComponentFile("Spinner.tsx");
    expect(tsx).toContain("StateDot.module.css");
    for (const cls of ["spinnerTrack", "spinnerRotor", "spinnerClip", "spinnerArc"]) {
      expect(tsx, cls).toContain(cls);
    }
    expect(tsx).toContain('data-side="left"');
    expect(tsx).toContain('data-side="right"');
    const css = await readOwn("Spinner.module.css");
    expect(css).toContain("--dsh-state-dot-stroke");
    expect(css).toContain("--dsh-state-dot-inset");
    expect(css).not.toContain("28px");
    expect(css).not.toContain("@keyframes");
  });

  test("Tabs 的选中条是胶囊：::after 有 border-radius: 999px 与 corner-shape: round（对齐上游 ConversationRoot）", async () => {
    const css = await readOwn("Tabs.module.css");
    const rule = ruleBodyOf(css, ".tab::after");
    expect(rule).not.toBeNull();
    expect(rule).toContain("border-radius: 999px;");
    expect(rule).toContain("corner-shape: round;");
    // 禁用的 tab 有视觉（不只是 cursor: default）。
    const disabled = ruleBodyOf(css, '.tab[aria-disabled="true"]');
    expect(disabled).toContain("opacity: 0.4;");
  });

  test("Button extra 的禁用视觉在 recipe 的 state 变体里（focusableWhenDisabled 不落原生 disabled）", async () => {
    const source = await readOwn("Button.extra.css.ts");
    const info = parseRecipeSource(source);
    // `disabled` / `pending` 是 ui-sdk button 的 state 字段；`tone` 是我们的设计变体。
    expect(info.variants.disabled).toEqual(["true"]);
    expect(info.variants.pending).toEqual(["true"]);
    expect(info.variants.tone).toEqual(["danger"]);
    // 禁用视觉：禁用光标 + 透明（`vars.opacity.disabled` 的 0.4）；hover / active 的跳档靠 token 重绑复位。
    expect(source).toContain('cursor: "not-allowed"');
    expect(source).toContain("opacity: vars.opacity.disabled");
    for (const variable of [
      "--dsw-alias-button-primary-hover",
      "--dsw-alias-button-tool-bar-hover",
      "--dsw-alias-interactive-bg-hover",
      "--dsw-alias-interactive-bg-active",
    ]) {
      expect(source, variable).toContain(variable);
    }
    // 过渡期例外有注释：说明上游表还在读 --dsw-*（应用给上游阶段消除）。
    expect(source).toContain("过渡期：上游 Button.module.css 读 --dsw-*");
  });

  test("SegmentedControl extra 有 aria-checked 的选中、aria-disabled 的禁用与 hover 收回", async () => {
    const css = await readOwn("SegmentedControl.extra.module.css");
    expect(ruleBodyOf(css, '.tab[aria-checked="true"]')).toContain(
      "color: var(--dsw-alias-label-primary);",
    );
    const disabled = ruleBodyOf(css, '.tab[data-slot][aria-disabled="true"]');
    expect(disabled).toContain("opacity: 0.4;");
    expect(disabled).toContain("cursor: default;");
    expect(ruleBodyOf(css, '.tab[data-slot][aria-disabled="true"]:hover')).toContain(
      "color: var(--dsw-alias-label-secondary);",
    );
    // 不加载 ui-sdk 默认层后，原先那条「复位轨道 1px 边框」的规则不再留。
    expect(css).not.toContain("border: 0;");
  });

  test("Tooltip 吃上游 Tooltip.module.css（动画 / 变体随之而来），本包表只剩 [data-side] 的定位复位", async () => {
    const tsx = await readComponentFile("Tooltip.tsx");
    expect(tsx).toContain("Tooltip.module.css");
    expect(tsx).toContain("uiCss.bubble");
    const css = await readOwn("Tooltip.module.css");
    // 只剩一条复位规则：几何 / 颜色 / 动画都不在本包。
    expect(selectorsOf(css)).toEqual([".bubble[data-slot][data-side]"]);
    expect(ruleBodyOf(css, ".bubble[data-slot][data-side]")).toContain("transform: none;");
  });

  test("圆角不写字面量：ListGroup 与布局原语的卡片底座走 --dsw-radius-* token", async () => {
    const group = await readOwn("ListGroup.module.css");
    const groupRule = ruleBodyOf(group, ".group");
    expect(groupRule).toContain("border-radius: var(--dsw-radius-lg);");
    expect(groupRule).not.toMatch(/border-radius:\s*\d+px/u);
    const layout = await readOwn("../layouts/layout.module.css");
    const boxed = ruleBodyOf(layout, ".boxed");
    expect(boxed).toContain("border-radius: var(--dsw-radius-lg);");
    expect(boxed).not.toMatch(/border-radius:\s*\d+px/u);
  });

  test("禁用视觉覆盖两种落点：自写按钮的 `:disabled` 与 `[aria-disabled]` 是同一块规则；Button 的原生落点在上游表", async () => {
    const upstream = await readSource(
      "vendor/deepseek-harness/packages/client/ui-primitives/src/client/Button.module.css",
    );
    expect(ruleBodyOf(upstream, ".button:disabled")).toContain("opacity: 0.4;");
    const cases: readonly (readonly [string, string])[] = [
      ["ListRowButton.module.css", '.row[aria-disabled="true"]'],
      ["IconButton.module.css", '.iconButton[aria-disabled="true"]'],
      ["SeatButton.module.css", '.seat[aria-disabled="true"]'],
    ];
    for (const [file, held] of cases) {
      const css = await readOwn(file);
      const block = ruleBodyOf(css, held);
      expect(block, `${file} 缺 ${held}`).not.toBeNull();
      // ui-sdk 的两种禁用落点（原生 `disabled` 与 `aria-disabled`）读同一个规则块：少一个就红。
      expect(
        ruleBodyOf(css, held.replace('[aria-disabled="true"]', ":disabled")),
        `${file} 的 :disabled 与 [aria-disabled] 不是同一块规则`,
      ).toBe(block);
      expect(block, file).toContain("cursor:");
    }
  });

  test("未定义 token 照抄引用、不换近义 token", async () => {
    expect(await readOwn("SeatButton.module.css")).toContain("var(--dsw-alias-label-quaternary)");
    expect(await readOwn("../layouts/layout.module.css")).toContain("var(--dsw-alias-label-error");
  });

  test("SeatButton 的几何对齐上游座位（--dsw-radius-sm 而不是 999px 胶囊），hover 在 @media (hover: hover) 里", async () => {
    const css = await readOwn("SeatButton.module.css");
    const seat = ruleBodyOf(css, ".seat");
    expect(seat).toContain("border-radius: var(--dsw-radius-sm);");
    expect(seat).not.toContain("999px");
    expect(css).toContain("@media (hover: hover)");
  });

  test("Checkbox 吃上游 Checkbox.module.css：方框与状态挂在指示器的 data-checked / data-indeterminate 上", async () => {
    const tsx = await readComponentFile("Checkbox.tsx");
    expect(tsx).toContain("Checkbox.module.css");
    expect(tsx).toContain("uiCss.checkbox");
    const css = await readOwn("Checkbox.extra.module.css");
    expect(ruleBodyOf(css, ".indicator[data-slot][data-checked]")).toContain(
      "background: var(--dsw-alias-button-primary-fill);",
    );
    expect(ruleBodyOf(css, ".indicator[data-slot][data-indeterminate]::after")).toContain(
      "corner-shape: round;",
    );
    expect(ruleBodyOf(css, ".checkbox[data-slot]:focus-visible")).toContain("outline-offset: 2px;");
    expect(ruleBodyOf(css, ".checkbox[data-slot][data-disabled]")).toContain("opacity: 0.5;");
  });

  test("Toggle 吃上游 Pill.module.css：按下档挂 data-pressed（上游用 .active 类）", async () => {
    const tsx = await readComponentFile("Toggle.tsx");
    expect(tsx).toContain("Pill.module.css");
    expect(tsx).toContain("uiCss.pill");
    expect(tsx).toContain("uiCss.interactive");
    const css = await readOwn("Toggle.extra.module.css");
    expect(ruleBodyOf(css, ".pill[data-slot][data-pressed]")).toContain(
      "background: var(--dsw-alias-button-ghost-active-fill);",
    );
  });

  test("自写样式表（无上游同名件）：token 只用 --dsw-*，圆角走 --dsw-radius-* 或胶囊 999px", async () => {
    // ui-sdk 在同一元素上用内联 style 写的变量：渐变色 / 位置是行为给的数据，不是另一套主题体系。
    const uiSdkVariables: readonly string[] = [
      "--color-area-background",
      "--color-slider-background",
      "--color-slider-spectrum",
      "--color-slider-thumb-position",
      // 面板宽度（ui-sdk 量完内容后写）
      "--viewport-width",
      "--viewport-height",
      // 瀑布图每行的起止 / 层级与刻度位置（ui-sdk 内联写的数据）
      "--waterfall-start",
      "--waterfall-size",
      "--waterfall-tick",
      "--waterfall-level",
    ];
    for (const file of [
      "RadioGroup.module.css",
      "Label.module.css",
      "NumberInput.module.css",
      "PasswordInput.module.css",
      "Select.module.css",
      "Combobox.module.css",
      "Autocomplete.module.css",
      "Listbox.module.css",
      "Command.module.css",
      "OtpInput.module.css",
      "TokenInput.module.css",
      "TimeInput.module.css",
      "Accordion.module.css",
      "Collapsible.module.css",
      "Avatar.module.css",
      "Progress.module.css",
      "Meter.module.css",
      "Pagination.module.css",
      "Timeline.module.css",
      "Popover.module.css",
      "Calendar.module.css",
      "DateInput.module.css",
      "DatePicker.module.css",
      "ColorPicker.module.css",
      "ImageCropper.module.css",
      "Rating.module.css",
      "Resizable.module.css",
      "Slider.module.css",
      "FileInput.module.css",
      "FileInput.extra.module.css",
      "HoverCard.extra.module.css",
      "AlertDialog.module.css",
      "Carousel.module.css",
      "Drawer.module.css",
      "Menubar.module.css",
      "NavigationMenu.module.css",
      "ScrollArea.module.css",
      "Stepper.module.css",
      "ToggleGroup.module.css",
      "Toolbar.module.css",
      "Tree.module.css",
      "TriggerMenu.module.css",
      "Waterfall.module.css",
    ]) {
      const css = await readOwn(file);
      for (const match of css.matchAll(/var\((--[a-z0-9-]+)/gu)) {
        const name = match[1] ?? "";
        expect(
          name.startsWith("--dsw-") || uiSdkVariables.includes(name),
          `${file} 引了非主题 token ${name}`,
        ).toBe(true);
      }
      for (const match of css.matchAll(/border-radius:\s*([^;]+);/gu)) {
        const value = (match[1] ?? "").trim();
        expect(
          value.startsWith("var(--dsw-radius-") || value === "999px",
          `${file} 的 border-radius 写了字面量 ${value}`,
        ).toBe(true);
      }
    }
  });

  test("自写样式表不写颜色字面量：颜色一律走 --dsw-* token", async () => {
    for (const file of [
      "RadioGroup.module.css",
      "Label.module.css",
      "NumberInput.module.css",
      "PasswordInput.module.css",
      "Select.module.css",
      "Combobox.module.css",
      "Autocomplete.module.css",
      "Listbox.module.css",
      "Command.module.css",
      "OtpInput.module.css",
      "TokenInput.module.css",
      "TimeInput.module.css",
      "Accordion.module.css",
      "Collapsible.module.css",
      "Avatar.module.css",
      "Progress.module.css",
      "Meter.module.css",
      "Pagination.module.css",
      "Timeline.module.css",
      "Popover.module.css",
      "Calendar.module.css",
      "DateInput.module.css",
      "DatePicker.module.css",
      "ColorPicker.module.css",
      "ImageCropper.module.css",
      "Rating.module.css",
      "Resizable.module.css",
      "Slider.module.css",
      "FileInput.module.css",
      "FileInput.extra.module.css",
      "HoverCard.extra.module.css",
      "AlertDialog.module.css",
      "Carousel.module.css",
      "Drawer.module.css",
      "Menubar.module.css",
      "NavigationMenu.module.css",
      "ScrollArea.module.css",
      "Stepper.module.css",
      "ToggleGroup.module.css",
      "Toolbar.module.css",
      "Tree.module.css",
      "TriggerMenu.module.css",
      "Waterfall.module.css",
    ]) {
      const css = await readOwn(file);
      // 十六进制色与 rgb()/hsl() 都不许写：主题换肤只认 --dsw-* token。
      expect(css, `${file} 写了十六进制颜色`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/u);
      expect(css, `${file} 写了 rgb()/hsl() 颜色`).not.toMatch(/\b(?:rgba?|hsla?)\(/u);
    }
  });

  test("胶囊（999px）配 corner-shape: round：自写表里的胶囊圆角与那条约定一一配对", async () => {
    for (const file of [
      "RadioGroup.module.css",
      "Checkbox.extra.module.css",
      "Avatar.module.css",
      "Progress.module.css",
      "Meter.module.css",
      "Timeline.module.css",
      "Slider.module.css",
      "ColorPicker.module.css",
      "Resizable.module.css",
      "Carousel.module.css",
      "ScrollArea.module.css",
      "Stepper.module.css",
      "Waterfall.module.css",
    ]) {
      const css = await readOwn(file);
      const pills = css.match(/border-radius:\s*999px;/gu)?.length ?? 0;
      const shapes = css.match(/corner-shape:\s*round;/gu)?.length ?? 0;
      expect(pills, file).toBeGreaterThan(0);
      expect(shapes, `${file} 的 999px 与 corner-shape: round 不配对`).toBe(pills);
    }
  });

  test("复用的浮层材质类在上游表里存在：Select / Combobox / Autocomplete 吃 MenuSurface 的 .surface 与 .material", async () => {
    // `.surface` / `.material` 是静态类（不是状态选择器），抽取判据看不见它们 —— 上游哪天改名，
    // 这里先红，不让 classes() 静默把材质丢成空串。
    const surface = await readSource(
      "vendor/deepseek-harness/packages/client/ui-primitives/src/client/MenuSurface.module.css",
    );
    const declared = selectorsOf(surface);
    expect(declared).toContain(".surface");
    expect(declared).toContain(".material");
    for (const file of ["Select.tsx", "Combobox.tsx", "Autocomplete.tsx", "Menubar.tsx"]) {
      const tsx = await readComponentFile(file);
      expect(tsx, file).toContain("MenuSurface.module.css");
      expect(tsx, file).toContain("surfaceCss.surface");
      expect(tsx, file).toContain("surfaceCss.material");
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

  /** 去掉注释（`//` 行注释与块注释）：判据只看代码 —— 注释里提上游变量名是说明文字，不算引用。 */
  function withoutComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//gu, " ").replace(/\/\/[^\n]*$/gmu, " ");
  }

  test("token 只走主题契约：vars.<path> 解析成 var(--zui-…)，源里所有 --dsw-* 出现逐名白名单（过渡期重绑例外）", async () => {
    // 过渡期例外（**逐名白名单**：键名 `"--dsw-…":`、`var(--dsw-…)` 值、字符串里出现都算）：
    // 上游 `Button.module.css` 还在读 `--dsw-alias-*`（`--dsw-*` 的运行时映射 / 复写是后续阶段的事），
    // `Button.extra.css.ts` 在 `vars` 里把这几个名字重绑回本态 / our 错误色。核对过：
    // `--dsw-alias-button-tool-bar-fill` 确实是 `"--dsw-alias-button-tool-bar-hover": "var(--dsw-alias-button-tool-bar-fill)"`
    // 的**值引用**（不是残留）。「应用给上游」阶段把上游视觉搬进 our recipe 后整份删掉；
    // **别的 `.css.ts` 不许再加 `--dsw-*`**（键名也不行）。
    const upstreamRebindWhitelist: Readonly<Record<string, readonly string[]>> = {
      "Button.extra.css.ts": [
        "--dsw-alias-button-primary-fill", // tone=danger 重绑的键 + disabled 重绑的值引用
        "--dsw-alias-button-primary-hover", // disabled / pending 重绑的键
        "--dsw-alias-button-tool-bar-fill", // disabled 重绑的值引用（--dsw-alias-button-tool-bar-hover 的目标）
        "--dsw-alias-button-tool-bar-hover", // disabled / pending 重绑的键
        "--dsw-alias-interactive-bg-hover", // disabled / pending 重绑的键
        "--dsw-alias-interactive-bg-active", // disabled / pending 重绑的键
      ],
    };
    for (const [name, text] of await vanillaSources()) {
      const allowed = upstreamRebindWhitelist[name] ?? [];
      for (const matched of text.matchAll(/vars((?:\.[A-Za-z0-9_$]+|\[["'][^"']+["']\])+)/gu)) {
        const path = matched[1] ?? "";
        const value = themeVarAt(path);
        expect(typeof value, `${name} 的 vars${path} 不在主题契约里`).toBe("string");
        // our design system 的变量名 = `zui-<path kebab>`（our 命名；上游 `--dsw-*` 的映射 / 复写是后续阶段）。
        expect(value, `${name} 的 vars${path}`).toMatch(/^var\(--zui-[a-z0-9-]+\)$/u);
      }
      // 字面量 `var(--*)` 只用主题前缀（`--zui-*`）或白名单名。
      for (const matched of text.matchAll(/var\(\s*(--[a-z0-9-]+)/gu)) {
        const token = matched[1] ?? "";
        const ok = token.startsWith("--zui-") || allowed.includes(token);
        expect(ok, `${name} 引了非主题 token ${token}`).toBe(true);
      }
      // 源里**所有** `--dsw-*` 出现（键名 / 值 / 字符串）都必须在白名单里：新迁移的 `.css.ts` 一处都不许有。
      const code = withoutComments(text);
      const appeared = new Set<string>();
      for (const matched of code.matchAll(/--dsw-[a-z0-9-]*[a-z0-9]/gu)) appeared.add(matched[0]);
      const unexpected = [...appeared].filter((token) => !allowed.includes(token));
      expect(unexpected, `${name} 出现了白名单外的 --dsw-* 变量`).toEqual([]);
      // 防过期条目：白名单里写的每个名字都必须真的出现在源里（删了实现没删白名单 → 这里红）。
      expect(
        allowed.filter((token) => !appeared.has(token)),
        `${name} 的白名单有过期条目（源里已不出现）`,
      ).toEqual([]);
    }
  });

  test("组件 .css.ts 只用 semantic 颜色，不直接读 color.scale（色阶只给 semantic 层引用）", async () => {
    for (const [name, text] of await vanillaSources()) {
      expect(text, `${name} 直接读了 vars.color.scale`).not.toMatch(/vars\.color\.scale\b/u);
    }
  });

  test("自写 .css.ts 不写字面量：颜色 / 间距 / 字号 / 行高 / 字重 / 圆角 / 透明度 / 阴影只走 vars（或允许清单）", async () => {
    // 允许的字面量：0 / 100% / auto / transparent / currentColor / 999px（胶囊）。
    const allowedLiterals = new Set([
      "0",
      "0px",
      "100%",
      "auto",
      "transparent",
      "currentColor",
      "999px",
    ]);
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
      "minHeight",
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
        // 值里含 `vars.`（含 `0.5px solid ${vars...}` 这种复合写法）或在允许清单里才放行。
        const ok = value.includes("vars.") || allowedLiterals.has(value);
        expect(ok, `${name} 的 ${property} 写了字面量 ${value}`).toBe(true);
      }
    }
  });
});
