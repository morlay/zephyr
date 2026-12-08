// 钉 `typeReexports` 的**分组形态**：一个上游包的词汇常分散在多个说明符上。
//
// 为什么需要：裸名字那形态把说明符**强制成包根**，于是「`/types` 与包根各放一半」的词汇只能手写在
// `_internal/index.ts` 里兜着（`dsh-session` 的 `SkillEntry` 一族、`dsh-command` 的 `CommandDescriptor`
// 别名）。按用户口径「上游有的词汇就该由契约面转出」，那类手写兜必须收回生成器。
import { describe, expect, test } from "vitest";
import { renderTypeReexports } from "../render.ts";

const ROOT = "@deepseek-ai/dsh-probe";

describe("`typeReexports`：包根 / default 别名 / 子路径", () => {
  test("包根普通名（老写法，保持可用）", () => {
    expect(renderTypeReexports(ROOT, ["Session", "SkillEntry"], [])).toEqual([
      'export type { Session, SkillEntry } from "@deepseek-ai/dsh-probe";',
    ]);
  });

  test("包根 + `default` 改名（`export type { default as X }`）", () => {
    expect(
      renderTypeReexports(
        ROOT,
        [{ names: ["default"], aliases: { default: "SessionControllerPlugin" } }],
        [],
      ),
    ).toEqual(['export type { default as SessionControllerPlugin } from "@deepseek-ai/dsh-probe";']);
  });

  test("语义子路径：同说明符的名字合成一行、按说明符排序", () => {
    expect(
      renderTypeReexports(
        ROOT,
        [
          {
            names: ["SkillEntry", "SkillListRequest"],
            specifier: "@deepseek-ai/dsh-probe/types",
          },
          "Session",
          { names: ["SkillListValue"], specifier: "@deepseek-ai/dsh-probe/types" },
        ],
        [],
      ),
    ).toEqual([
      'export type { Session } from "@deepseek-ai/dsh-probe";',
      'export type { SkillEntry, SkillListRequest, SkillListValue } from "@deepseek-ai/dsh-probe/types";',
    ]);
  });

  test("HEAD 兜底（`inherited`）仍走默认说明符，且带 TODO 注释", () => {
    const lines = renderTypeReexports(ROOT, [], ["Legacy"]);
    expect(lines[0]).toContain("TODO");
    expect(lines[1]).toBe('export type { Legacy } from "@deepseek-ai/dsh-probe";');
  });
});
