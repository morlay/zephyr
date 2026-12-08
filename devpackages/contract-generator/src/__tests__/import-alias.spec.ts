// 钉**「别名 import 要映射回原名」**这条通式（不是 `ClientContext` 那一个名字）。
//
// 实测缺陷：上游 `dsh-client-ui-commands/src/client/contract.ts:7` 写的是
// `import type { Context as ClientContext } from '@deepseek-ai/cordis'`——`ClientContext` 是**那个文件里的别名**，
// cordis 只导出 `Context`。生成器拿「局部名」当「导出名」写进产物，于是
// `command-ui.contract.client.ts` 出现 `import type { ClientContext } from "@deepseek-ai/cordis"`（TS2305），
// 而报错在产物里、离根因很远。
//
// 口径（两步都要）：
//   ① 名字解析那一步用**原名**（去上游那个说明符上找的是它）；
//   ② 产物写**别名 import**（`X as Y`）——签名抄的是原文，局部名不能改。
import { describe, expect, test } from "vitest";
import { typeOriginsOf } from "../project.ts";
import { renderContract, renderEvents } from "../render.ts";
import { type Node, parseSync } from "../oxc.ts";
import type { UpstreamFacts } from "../facts.ts";

const NL = String.fromCharCode(10);

/**
 * 一段源码 → 一份解析结果（用例里构造最小上游形状）。
 * @param source - 源码。
 * @returns 解析结果。
 */
function parsed(source: string): { path: string; source: string; program: Node } {
  // oxlint-disable-next-line node/no-sync -- oxc-parser 只有同步入口（纯 CPU 解析，不碰 IO）
  return { path: "probe.ts", source, program: parseSync("probe.ts", source).program };
}

/** 一份最小事实（用例只关心形态，不关心上游包名）。 */
const facts: UpstreamFacts = {
  name: "@deepseek-ai/dsh-probe",
  dir: "packages/probe/probe",
  hasRemoteFace: false,
  contextServices: [],
  brandModulePath: null,
  brandCastFunctions: [],
};

describe("名字解析：别名 import 记的是**原名**，不是局部名", () => {
  test("`import type { Context as ClientContext }` → 键是局部名、出处的名字是 `Context`", () => {
    const files = [
      parsed(
        [
          "import type { Context as ClientContext } from '@deepseek-ai/cordis'",
          "import type { Config } from './config.ts'",
          "export interface Probe {",
          "  popupFor(actx: ClientContext): void",
          "}",
        ].join(NL),
      ),
    ];
    const origins = typeOriginsOf(files, "@deepseek-ai/dsh-probe");
    // 键是签名里用的那个名字（局部名）。
    expect(origins.get("ClientContext")).toEqual({
      specifier: "@deepseek-ai/cordis",
      imported: "Context",
    });
    // 没有别名时原名就是局部名——这条通式不改任何既有名字。
    expect(origins.get("Config")).toEqual({ specifier: "./config.ts", imported: "Config" });
  });

  test("**不是** `ClientContext` 那一个名字专属：任意 `A as B` 都按同一条走", () => {
    const files = [
      parsed(
        [
          "import type { Registry as UpstreamRegistry, Extra as Renamed } from '@deepseek-ai/dsh-probe/src/registry.ts'",
        ].join(NL),
      ),
    ];
    const origins = typeOriginsOf(files, "@deepseek-ai/dsh-probe");
    expect(origins.get("UpstreamRegistry")).toEqual({
      specifier: "@deepseek-ai/dsh-probe/src/registry.ts",
      imported: "Registry",
    });
    expect(origins.get("Renamed")?.imported).toBe("Extra");
  });
});

describe("产物：别名写成 `X as Y`（签名抄原文，局部名不动）", () => {
  test("契约面：签名里的 `ClientContext` 配 `Context as ClientContext` 的 import", () => {
    const text = renderContract(
      facts,
      { key: "commandUi", typeName: "CommandUiService", side: "client" },
      [
        {
          name: "popupFor",
          kind: "method",
          signature: "(actx: ClientContext): () => void",
          typeRefs: ["ClientContext"],
        },
      ],
      {
        className: "CommandUiClient",
        shape: "project",
        wrappedField: "commandUiService",
        injectableName: "commandUi",
        typeSpecifiers: new Map([
          ["ClientContext", { specifier: "@deepseek-ai/cordis", imported: "Context" }],
        ]),
      },
    );
    expect(text).toContain(
      'import type { Context as ClientContext } from "@deepseek-ai/cordis";',
    );
    expect(text).toContain("abstract popupFor(actx: ClientContext): () => void;");
    // 不许把局部名当导出名写出去（那正是这条缺陷）。
    expect(text).not.toContain('{ ClientContext } from "@deepseek-ai/cordis"');
  });

  test("事件面：载荷里的局部名同样配 `X as Y`", () => {
    const text = renderEvents(
      facts,
      [
        {
          name: "probe/changed",
          mode: "emit",
          parameters: ["ClientContext"],
          returned: "void",
          declaredIn: "probe.ts",
        },
      ],
      {},
      new Map([
        [
          "probe/changed",
          new Map([
            ["ClientContext", { specifier: "@deepseek-ai/cordis", imported: "Context" }],
          ]),
        ],
      ]),
    );
    expect(text).toContain(
      'import type { Context as ClientContext } from "@deepseek-ai/cordis";',
    );
    expect(text).toContain("extends EventEmitter<[ClientContext]>");
  });
});
