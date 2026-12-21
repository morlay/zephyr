// 文档判据六条的自测：规则与边界**唯一**的 home 是 `../docs-links.ts`，这里按判据逐条断言。
//
// 用例都造**真的临时 md 树**（不去假 fs）：死链判的是「目标在不在盘上」，假出来的存在性会把
// 解析（相对路径 / 锚点 / 目录）这一层一起假掉——那正是这条判据最容易错的地方。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import {
  DESIGN_SECTIONS,
  DOC_RULES,
  formatViolation,
  historyTenseAppliesTo,
  isDesignDoc,
  isScannedDoc,
  lineCapOf,
  scanDocs,
  skillRootOf,
} from "../docs-links.ts";

/**
 * 造一棵临时 md 树。
 * @param files 相对路径 → 内容。
 * @returns 树的根（绝对路径）。
 */
async function makeTree(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "devkit-docs-links-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

describe("① 死链", () => {
  test("目标不存在就是 error；外链 / 邮箱 / 锚点 / 代码块里的都不算", async () => {
    const root = await makeTree({
      "AGENTS.md": [
        "# 根",
        "",
        "见[记录树布局](./.agents/README.md) 与[那一节的锚点](./.agents/README.md#顶层)。",
        "见[没有的那份](./.agents/missing.md)。",
        "外链[官方文档](https://example.com/x) · 邮箱[我](mailto:a@b.co) · 本节[判据](#判据)。",
        "```",
        "见[代码块里的例子](./whatever.md)。",
        "```",
        "",
      ].join("\n"),
      ".agents/README.md": "# 记录树\n",
    });
    const { violations } = await scanDocs(root);
    expect(violations.map((violation) => violation.rule)).toEqual(["dead-link"]);
    const [dead] = violations;
    expect(dead?.file).toBe("AGENTS.md");
    expect(dead?.line).toBe(4);
    // 报错要说清「按哪个路径解析的」，不然读者还得自己数 `../`。
    expect(dead?.why).toContain(".agents/missing.md");
    expect(dead?.why).toContain("目标不存在");
  });
});

describe("② label 重写文件名", () => {
  test("等于 basename / 去扩展名的 basename / 目录名都是 error；说清内容的 label 不红", async () => {
    const root = await makeTree({
      ".agents/standards/README.md": [
        "| 文件 | 说明 |",
        "| --- | --- |",
        "| [HOW_TO_VERIFY.md](./HOW_TO_VERIFY.md) | 反例：等于 basename |",
        "| [怎么验证](./HOW_TO_VERIFY.md) | 正例：说清点进去得到什么 |",
        "| [RECORD_FORMAT](./RECORD_FORMAT.md) | 反例：等于去扩展名的 basename |",
        "| [adrs](../adrs) | 反例：等于目录名 |",
        "| [各层的决策记录](../adrs) | 正例 |",
        "| [仓库根规则](../../AGENTS.md) | 正例 |",
        "| [`AGENTS.md`](../../AGENTS.md) | 反例：反引号不影响判定 |",
        "| [`src/schema.ts`](../../src/schema.ts) | 反例：label 是一段路径 |",
        "| [表格渲染的实现](../../src/schema.ts) | 正例：说清它是什么 |",
        "",
      ].join("\n"),
      ".agents/standards/HOW_TO_VERIFY.md": "# 怎么验证\n",
      ".agents/standards/RECORD_FORMAT.md": "# 记录格式\n",
      ".agents/adrs/20260101-一条决策.md": "# 一条决策\n",
      "AGENTS.md": "# 根\n",
      "src/schema.ts": "export {};\n",
    });
    const { violations } = await scanDocs(root);
    expect(violations.map((violation) => violation.rule)).toEqual([
      "label-rewrite",
      "label-rewrite",
      "label-rewrite",
      "label-rewrite",
      "label-rewrite-file",
    ]);
    expect(violations.map((violation) => violation.line)).toEqual([3, 5, 6, 9, 10]);
  });

  test("同一条命中落在代码文件上报 label-rewrite-file（与文档目标同一个判据）", async () => {
    const root = await makeTree({
      ".agents/standards/README.md":
        "见 [`rules.ts`](../../devpackages/devkit/src/audit/rules.ts)。\n",
      "devpackages/devkit/src/audit/rules.ts": "export {};\n",
    });
    const { violations } = await scanDocs(root);
    expect(violations.map((violation) => violation.rule)).toEqual(["label-rewrite-file"]);
    expect(DOC_RULES["label-rewrite-file"].mode).toBe("error");
  });
});

describe("③ 裸路径", () => {
  test("正文里的仓库内路径要报；标题行、行内代码、已经在链接里的不算", async () => {
    const root = await makeTree({
      ".agents/standards/x.md": [
        "# 判据在 AGENTS.md",
        "",
        "见 packages/zephyr/AGENTS.md 那一节。",
        "见 `packages/zephyr/AGENTS.md`（行内代码，不算）。",
        "见[框架层规则](../../packages/zephyr/AGENTS.md)。",
        "见 HOW_TO_VERIFY.md 的判据。",
        "",
      ].join("\n"),
      "packages/zephyr/AGENTS.md": "# 框架层\n",
    });
    const { violations } = await scanDocs(root);
    const bare = violations.filter((violation) => violation.rule === "bare-path");
    expect(bare.map((violation) => violation.line)).toEqual([3, 6]);
    expect(bare[0]?.why).toContain("packages/zephyr/AGENTS.md");
    expect(bare[1]?.why).toContain("HOW_TO_VERIFY.md");
  });
});

describe("合规样例", () => {
  test("正例文档一处都不红，且扫到的份数说得出", async () => {
    const root = await makeTree({
      "AGENTS.md":
        "# 根\n\n规则见[记录树的布局](./.agents/README.md)，判据见[怎么算验证过](./.agents/standards/HOW_TO_VERIFY.md)。\n",
      ".agents/README.md": "# 记录树\n\n上级是[仓库根规则](../AGENTS.md)。\n",
      ".agents/standards/HOW_TO_VERIFY.md":
        "# 怎么算验证过\n\n词的定义见[记录树](../README.md)。\n",
      "packages/x/notes.md": "# 不在判据范围内的随手笔记\n\n见 [坏的](./没有.md)。\n",
    });
    const { files, violations } = await scanDocs(root);
    expect(violations).toEqual([]);
    // `packages/x/` 下的 md 不是 AGENTS.md / README.md，也不在 `.agents/` 下：不进判据。
    expect(files).toBe(3);
  });
});

describe("判据范围", () => {
  test("`.agents/**` 与每份 AGENTS.md / README.md；产物与临时目录不进", () => {
    expect(isScannedDoc(".agents/standards/README.md")).toBe(true);
    expect(isScannedDoc("packages/zephyr/AGENTS.md")).toBe(true);
    expect(isScannedDoc("packages/zephyr/README.md")).toBe(true);
    expect(isScannedDoc("packages/zephyr/notes.md")).toBe(false);
    expect(isScannedDoc("vendor/anything/README.md")).toBe(false);
    expect(isScannedDoc("apps/x/target/README.md")).toBe(false);
    expect(isScannedDoc("devpackages/devkit/node_modules/x/README.md")).toBe(false);
    expect(isScannedDoc("packages/zephyr/src/index.ts")).toBe(false);
  });
});

describe("失败输出", () => {
  test("三行：文件:行 + 那一行原文 + 为什么不行", async () => {
    const root = await makeTree({
      ".agents/standards/x.md": "# 判据\n\n见 [没有的那份](./missing.md)。\n",
    });
    const { violations } = await scanDocs(root);
    const [violation] = violations;
    if (violation === undefined) throw new Error("应当有一条死链");
    const lines = formatViolation(violation).split("\n");
    expect(lines[0]).toBe(".agents/standards/x.md:3  dead-link");
    expect(lines[1]).toBe("    原文 | 见 [没有的那份](./missing.md)。");
    expect(lines[2]).toContain("问题 | 目标不存在：`./missing.md`");
  });
});

describe("④ 篇幅上限", () => {
  test("上限按文档类型判；刚好到上限不红，多一行就红", async () => {
    const body = (lines: number): string => Array.from({ length: lines }, () => "一行").join("\n");
    const root = await makeTree({
      "AGENTS.md": body(60),
      "packages/zephyr/AGENTS.md": body(61),
      ".agents/standards/RECORD_FORMAT.md": body(81),
      ".agents/adrs/20260101-一条决策.md": body(41),
      ".agents/debts/20260101-一笔债.md": body(40),
      ".agents/designs/20260101-一份设计.md": body(201),
      ".agents/designs/20260101-刚好到上限.md": body(200),
    });
    const { violations } = await scanDocs(root);
    const caps = violations.filter((violation) => violation.rule === "line-cap");
    expect(caps.map((violation) => violation.file)).toEqual([
      ".agents/adrs/20260101-一条决策.md",
      ".agents/designs/20260101-一份设计.md",
      ".agents/standards/RECORD_FORMAT.md",
      "packages/zephyr/AGENTS.md",
    ]);
    const agents = caps.find((violation) => violation.file === "packages/zephyr/AGENTS.md");
    expect(agents?.why).toContain("共 61 行");
    expect(agents?.why).toContain("60");
    expect(lineCapOf(".agents/README.md")).toEqual({ cap: 60, kind: "AGENTS / README" });
    expect(lineCapOf(".agents/standards/x.md")).toEqual({ cap: 80, kind: "规范" });
    expect(lineCapOf(".agents/designs/20260101-刚好到上限.md")).toEqual({ cap: 200, kind: "设计" });
    expect(lineCapOf(".agents/skills/zephyr-design/SKILL.md")).toBeUndefined();
  });
});

describe("⑤ 带圈数字", () => {
  test("正文里的带圈数字红；行内代码与代码块里的不红", async () => {
    const root = await makeTree({
      ".agents/standards/x.md": [
        "# 判据",
        "",
        "1. 先①再②。",
        "2. 写法 `①` 是示例。",
        "```",
        "①",
        "```",
        "",
      ].join("\n"),
    });
    const { violations } = await scanDocs(root);
    const circled = violations.filter((violation) => violation.rule === "circled-number");
    expect(circled.map((violation) => violation.line)).toEqual([3]);
    expect(circled[0]?.why).toContain("①");
  });
});

describe("⑥ 只描述现状", () => {
  test("记录与入口文档写演变措辞红；规范与技能是规则文本的家，不红", async () => {
    const root = await makeTree({
      ".agents/designs/20260101-一份设计.md": "# 设计\n\n迁移自旧实现。\n",
      ".agents/standards/x.md": "# 规范\n\n不写「已废弃」。\n",
      ".agents/skills/x/SKILL.md": "# 技能\n\n不写「被 X 取代」。\n",
    });
    const { violations } = await scanDocs(root);
    const tense = violations.filter((violation) => violation.rule === "history-tense");
    expect(tense.map((violation) => violation.file)).toEqual([
      ".agents/designs/20260101-一份设计.md",
    ]);
    expect(historyTenseAppliesTo(".agents/standards/x.md")).toBe(false);
    expect(historyTenseAppliesTo("packages/zephyr/AGENTS.md")).toBe(true);
  });
});

describe("⑦ 技能目录自足", () => {
  test("技能内引用技能外的相对路径或项目路径就红；技能内的路径与项目约定措辞不红", async () => {
    const root = await makeTree({
      ".agents/skills/demo/SKILL.md": [
        "# 演示",
        "",
        "见[骨架的写法](./templates/spec.md) 与 `references/x.md`。",
        "见[项目规范](../../standards/HOW_TO_VERIFY.md)。",
        "命令写 `.agents/skills/demo/scripts/run.ts` 还在技能目录里，不越界。",
        "项目约定的记录格式规范（不写路径）不红。",
        "",
      ].join("\n"),
      ".agents/skills/demo/templates/spec.md": "# 骨架\n",
      ".agents/skills/demo/references/x.md": "# 参考\n",
      ".agents/standards/HOW_TO_VERIFY.md": "# 怎么验证\n",
    });
    const { violations } = await scanDocs(root);
    const escapes = violations.filter((violation) => violation.rule === "skill-escape");
    expect(escapes.map((violation) => violation.line)).toEqual([4]);
    expect(escapes[0]?.why).toContain("../../standards/HOW_TO_VERIFY.md");
    expect(skillRootOf(".agents/skills/demo/SKILL.md")).toBe(".agents/skills/demo");
    expect(skillRootOf(".agents/standards/RECORD_FORMAT.md")).toBeUndefined();
  });
});

describe("生成物（首行 @generated）只判死链", () => {
  test("路径 label 与裸路径不按人工写作判据报；死链仍红", async () => {
    const root = await makeTree({
      "packages/a/p/.agents/GLOSSARY.md": "# 探针\n",
      ".agents/GLOSSARY-MAP.md": [
        "<!-- @generated by devkit docs — 手改会被覆盖；改源后跑 just docs -->",
        "",
        "# 定义权地图",
        "",
        "- 定义处：[packages/a/p/.agents/GLOSSARY.md](../packages/a/p/.agents/GLOSSARY.md)",
        "- 词条：**A** · **B**",
        "裸着 packages/a/p/.agents/GLOSSARY.md 也不算错",
        "- 死链：[探针包（缺失）](./missing.md)",
        "",
      ].join("\n"),
    });
    const { violations } = await scanDocs(root);
    expect(violations.map((violation) => violation.rule)).toEqual(["dead-link"]);
  });
});

describe("⑨ 设计八节齐全", () => {
  /** 一篇模板齐、首屏带 `上行：` 的设计（用例按需替换某一节）。 */
  const template = (sections: readonly string[], head: readonly string[] = ["上行：无"]): string =>
    [
      "# 一份设计",
      "",
      "状态：已实现——一句话现状。",
      ...head,
      "",
      ...sections.flatMap((name) => ["## " + name, "", "无。", ""]),
    ].join("\n");

  test("模板八节按顺序齐全就绿；围栏里的 `## ` 不算节标题", async () => {
    const root = await makeTree({
      ".agents/designs/20260101-一份设计.md": template([...DESIGN_SECTIONS]),
      ".agents/designs/20260102-带图的设计.md": [
        "# 带图的设计",
        "",
        "上行：无",
        "",
        ...DESIGN_SECTIONS.flatMap((name, index) => [
          "## " + name,
          "",
          index === 0 ? ["```md", "## 不是节", "```"].join("\n") : "无。",
          "",
        ]),
      ].join("\n"),
    });
    const { violations } = await scanDocs(root);
    expect(violations.filter((violation) => violation.rule.startsWith("design-"))).toEqual([]);
  });

  test("缺节 / 自创节名 / 带序号 / 重排 / 重复各报各的，节名与位置都说清", async () => {
    const root = await makeTree({
      // 缺「取巧」：少一节，并自创一节、带一节号。
      ".agents/designs/20260101-缺节.md": template([
        "背景与问题",
        "现状事实",
        "设计与边界",
        "接口与契约",
        "行为与边界",
        "一、验收与验证",
        "备注",
      ]),
      // 重排：取舍跑到设计与边界前面。
      ".agents/designs/20260102-重排.md": template([
        "背景与问题",
        "现状事实",
        "取舍",
        "设计与边界",
        "接口与契约",
        "行为与边界",
        "验收与验证",
        "风险、已知限制与未决问题",
      ]),
      // 重复：现状事实写了两遍。
      ".agents/designs/20260103-重复.md": template([
        "背景与问题",
        "现状事实",
        "现状事实",
        "设计与边界",
        "接口与契约",
        "行为与边界",
        "验收与验证",
        "取舍",
        "风险、已知限制与未决问题",
      ]),
      // 整篇没有 `## ` 节。
      ".agents/designs/20260104-没有节.md": "# 没有节\n\n上行：无\n",
    });
    const { violations } = await scanDocs(root);
    const sections = violations.filter((violation) => violation.rule === "design-sections");
    const whys = (file: string): string[] =>
      sections.filter((violation) => violation.file === file).map((violation) => violation.why);

    expect(
      whys(".agents/designs/20260101-缺节.md").some((why) => why.includes("缺节：`取舍`")),
    ).toBe(true);
    expect(whys(".agents/designs/20260101-缺节.md").some((why) => why.includes("带序号"))).toBe(
      true,
    );
    expect(
      whys(".agents/designs/20260101-缺节.md").some((why) => why.includes("不是模板的节名")),
    ).toBe(true);
    expect(
      whys(".agents/designs/20260102-重排.md").some((why) => why.includes("节序与模板不一致")),
    ).toBe(true);
    expect(whys(".agents/designs/20260103-重复.md").some((why) => why.includes("节重复"))).toBe(
      true,
    );
    expect(
      whys(".agents/designs/20260104-没有节.md").some((why) => why.includes("整篇没有 `## ` 节")),
    ).toBe(true);
    // 缺节报在首屏标题那一行（缺的那节没有自己的行可指）。
    const missing = sections.find(
      (violation) =>
        violation.file === ".agents/designs/20260101-缺节.md" && violation.why.includes("缺节"),
    );
    expect(missing?.line).toBe(1);
  });

  test("只判 `.agents/designs/*.md`：规范 / ADR / 生成物里的 `## ` 自由写不红", async () => {
    const root = await makeTree({
      ".agents/standards/X.md": "# 规范\n\n## 随便哪一节\n\n无。\n",
      ".agents/adrs/20260101-一条决策.md": "# 一条决策\n\n## 决定\n\n无。\n",
      ".agents/designs/20260105-生成的设计.md": [
        "<!-- @generated by devkit docs — 手改会被覆盖 -->",
        "",
        "# 生成的设计",
        "",
        "## 只有一节",
        "",
        "无。",
        "",
      ].join("\n"),
    });
    const { violations } = await scanDocs(root);
    expect(violations.filter((violation) => violation.rule.startsWith("design-"))).toEqual([]);
    expect(isDesignDoc(".agents/designs/x.md")).toBe(true);
    expect(isDesignDoc("packages/a/p/.agents/designs/x.md")).toBe(true);
    expect(isDesignDoc(".agents/standards/X.md")).toBe(false);
  });
});

describe("⑩ 设计首屏有 `上行：` 行", () => {
  test("缺上行行就红；`上行：无` 与 `上行：[父篇](…)` 都合法；第一节之后的行不算首屏", async () => {
    const withHead = (head: readonly string[], tail: readonly string[] = []): string =>
      [
        "# 一份设计",
        "",
        "状态：已实现——一句话现状。",
        ...head,
        "",
        ...DESIGN_SECTIONS.flatMap((name, index) => [
          "## " + name,
          "",
          index === DESIGN_SECTIONS.length - 1 ? [...tail, "无。"].join("\n") : "无。",
          "",
        ]),
      ].join("\n");
    const root = await makeTree({
      ".agents/designs/20260101-缺上行.md": withHead(["关联：无"]),
      ".agents/designs/20260102-根.md": withHead(["上行：无", "关联：无"]),
      ".agents/designs/20260103-包级.md": withHead(["上行：[父篇](./20260102-根.md)", "关联：无"]),
      // 把上行写到最后一节里：不在首屏，照红。
      ".agents/designs/20260104-迟到.md": withHead(["关联：无"], ["上行：无"]),
    });
    const { violations } = await scanDocs(root);
    const upstream = violations.filter((violation) => violation.rule === "design-upstream");
    expect(upstream.map((violation) => violation.file)).toEqual([
      ".agents/designs/20260101-缺上行.md",
      ".agents/designs/20260104-迟到.md",
    ]);
    expect(upstream[0]?.why).toContain("上行：");
    expect(DOC_RULES["design-upstream"].mode).toBe("error");
    expect(DOC_RULES["design-sections"].mode).toBe("error");
  });
});
