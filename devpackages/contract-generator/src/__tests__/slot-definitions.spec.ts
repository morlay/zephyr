// 钉**位置定义面的投影判据**：读得对（键 / kind / scope / owner）、owner 的出处（哪个包、哪个文件、
// `/client` 转不转出）、类名映射、作用域选基类、撞了就红。
//
// 夹具是**上游 SlotMap 的声明文本**（不是从 vendor 读）：红的时候能一眼看出是读法错了，
// 还是上游新增了键。产物形状（`@Slot` / 类名）由 `renderSlotDefinitions` 定，这里只钉它的判据。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import { classNameOf, renderSlotDefinitions, renderSlotIndex } from "../slot-render.ts";
import {
  readSlotFacts,
  slotFactoryFactsOfFile,
  slotFactsOfFile,
  type OwnerDeclaration,
  type SlotFact,
} from "../slots.ts";

/** 一段上游 SlotMap 声明（几格：无 owner、泛型 owner、内联 owner、具名 owner）。 */
const SOURCE = [
  'declare module "@deepseek-ai/dsh-client-ui-slots/client" {',
  "  interface SlotMap {",
  '    "shell.overlay": { kind: "list"; scope: "root" }',
  '    "sidebar.toggle.badge": { kind: "single"; scope: "root"; owner: Record<never, never> }',
  '    "contextMenu.icon": { kind: "keyed"; scope: "root"; owner: { icon: string } }',
  '    "conversation.chat.node": {',
  '      kind: "keyed"',
  '      scope: "session"',
  "      owner: ChatNodeOwnerProps",
  "    }",
  "  }",
  "}",
].join("\n");

/** 一个位置键声明的模块文本（同一个键可以被多个包声明）。 */
function slotMapOf(key: string): string {
  return [
    'declare module "@deepseek-ai/dsh-client-ui-slots/client" {',
    "  interface SlotMap {",
    `    "${key}": { kind: "single"; scope: "root" }`,
    "  }",
    "}",
  ].join("\n");
}

/** 一个位置的 owner 出处（渲染用例的输入）。 */
function declarationOf(upstream: string, file: string, fromClient: boolean): OwnerDeclaration {
  return { upstream, file, fromClient };
}

/** 一个带上 owner 出处的位置事实。 */
function factWithOwner(ownerType: string, declaration: OwnerDeclaration): SlotFact {
  return {
    key: "sidebar.panellist.trailing",
    kind: "list",
    scope: "root",
    ownerType,
    ownerDeclaration: declaration,
    declaredIn: "x",
  };
}

/** 一个上游包的 `package.json`（`/client` 与 `./src/*` 两条出口）。 */
function packageJsonOf(name: string): string {
  return JSON.stringify({
    name,
    exports: { ".": "./src/index.ts", "./client": "./src/client/index.ts", "./src/*": "./src/*" },
  });
}

/**
 * 造一个上游根（`<包>/src/**`），跑完删掉（不用钩子：`vitest/no-hooks` 在本仓是 error）。
 * @param files - 相对路径 → 源码。
 * @param run - 用例主体，入参是上游根。
 */
async function withUpstream(
  files: Readonly<Record<string, string>>,
  run: (upstreamRoot: string) => Promise<void>,
): Promise<void> {
  const upstreamRoot = await mkdtemp(join(tmpdir(), "contract-generator-slots-"));
  try {
    for (const [path, text] of Object.entries(files)) {
      const full = join(upstreamRoot, path);
      await mkdir(dirname(full), { recursive: true });
      await writeFile(full, text, "utf8");
    }
    await run(upstreamRoot);
  } finally {
    await rm(upstreamRoot, { recursive: true, force: true });
  }
}

describe("位置事实读取：键 / kind / scope / owner", () => {
  test("读 SlotMap 的声明（不是扫字符串）：缺 owner 记 undefined，有 owner 记类型名", () => {
    expect(slotFactsOfFile(SOURCE, "src/client/slots.ts")).toEqual([
      {
        key: "shell.overlay",
        kind: "list",
        scope: "root",
        ownerType: undefined,
        declaredIn: "src/client/slots.ts",
      },
      {
        key: "sidebar.toggle.badge",
        kind: "single",
        scope: "root",
        ownerType: undefined,
        declaredIn: "src/client/slots.ts",
      },
      {
        key: "contextMenu.icon",
        kind: "keyed",
        scope: "root",
        ownerType: undefined,
        ownerInline: "{ icon: string }",
        ownerInlineRefs: [],
        declaredIn: "src/client/slots.ts",
      },
      {
        key: "conversation.chat.node",
        kind: "keyed",
        scope: "session",
        ownerType: "ChatNodeOwnerProps",
        declaredIn: "src/client/slots.ts",
      },
    ]);
  });

  test("泛型引用（`Record<never, never>`）与内联类型不是可 import 的 owner 类型名", () => {
    const facts = slotFactsOfFile(SOURCE, "src/client/slots.ts");
    expect(facts.find((fact) => fact.key === "sidebar.toggle.badge")?.ownerType).toBeUndefined();
    expect(facts.find((fact) => fact.key === "contextMenu.icon")?.ownerType).toBeUndefined();
    // 内联类型原样记下来（渲染时写进泛型实参），引用的具名类型另记。
    expect(facts.find((fact) => fact.key === "contextMenu.icon")?.ownerInline).toBe(
      "{ icon: string }",
    );
  });
});

describe("工厂位置（`SlotFactoryMap`）与 `inline`", () => {
  const FACTORY_SOURCE = [
    'declare module "@deepseek-ai/dsh-client-ui-slots/client" {',
    "  interface SlotMap {",
    '    "shell.overlay": { kind: "list"; scope: "root"; inline: true }',
    "  }",
    "  interface SlotFactoryMap {",
    '    "contextMenu.button": { scope: "root"; props: ContextMenuButtonProps }',
    "  }",
    "}",
  ].join("\n");

  test("读 SlotMap 的 inline 与 SlotFactoryMap 的工厂条目", () => {
    const [slot] = slotFactsOfFile(FACTORY_SOURCE, "src/client/index.ts");
    expect(slot?.inline).toBe(true);
    expect(slotFactoryFactsOfFile(FACTORY_SOURCE, "src/client/index.ts")).toEqual([
      { key: "contextMenu.button", scope: "root", declaredIn: "src/client/index.ts" },
    ]);
  });
});

describe("类名映射（分隔符不进类名）", () => {
  test("点 / 连字符 / 驼峰段 → PascalCase + `Slot`", () => {
    expect(classNameOf("sidebar")).toBe("SidebarSlot");
    expect(classNameOf("shell.overlay")).toBe("ShellOverlaySlot");
    expect(classNameOf("shell.quota-notice")).toBe("ShellQuotaNoticeSlot");
    expect(classNameOf("conversation.chat.turnTail")).toBe("ConversationChatTurnTailSlot");
  });
});

describe("位置定义渲染：scope 决定基类", () => {
  const root: SlotFact = factWithOwner(
    "SidebarOwnerProps",
    declarationOf("@deepseek-ai/dsh-client-ui-layout", "src/client/index.ts", true),
  );
  const scoped: SlotFact = {
    ...factWithOwner(
      "ChatNodeOwnerProps",
      declarationOf("@deepseek-ai/dsh-client-ui-chat", "src/client/contract/slots.ts", true),
    ),
    key: "chat.node",
    kind: "keyed",
    scope: "session",
  };

  test("scope=root → `SlotPosition<Owner>`（不引 ScopedSlotPosition）", () => {
    const text = renderSlotDefinitions({
      upstream: "@deepseek-ai/dsh-client-ui-layout",
      owner: "@morlay/zephyr-app",
      slots: [root],
    });
    expect(text).toContain('from "@morlay/zephyr-ui/contract"');
    expect(text).toContain("import { Slot, SlotPosition } from");
    expect(text).toContain(
      '@Slot({ key: "sidebar.panellist.trailing", kind: "list", scope: "root" })',
    );
    expect(text).toContain("extends SlotPosition<SidebarOwnerProps> {}");
    expect(text).toContain(
      'import type { SidebarOwnerProps } from "@deepseek-ai/dsh-client-ui-layout/client";',
    );
    expect(text).not.toContain("ScopedSlotPosition");
  });

  test("scope 非 root → `ScopedSlotPosition<Owner>`（并引入它）", () => {
    const text = renderSlotDefinitions({
      upstream: "@deepseek-ai/dsh-client-ui-conversation",
      owner: "@morlay/dsh-conversation",
      slots: [root, scoped],
    });
    expect(text).toContain("import { ScopedSlotPosition, Slot, SlotPosition } from");
    expect(text).toContain("extends ScopedSlotPosition<ChatNodeOwnerProps> {}");
    expect(text).toContain("extends SlotPosition<SidebarOwnerProps> {}");
  });

  test("没有 owner 类型 → `object`（不省略这一格、也不写空 import）", () => {
    const text = renderSlotDefinitions({
      upstream: "@deepseek-ai/dsh-client-ui-layout",
      owner: "@morlay/zephyr-app",
      slots: [{ key: "main", kind: "keyed", scope: "root", declaredIn: "x" }],
    });
    expect(text).toContain("extends SlotPosition<object> {}");
    expect(text).not.toContain("import type");
    // **本就没有 owner 的位置不算「退回」**：别把正常落 `object` 的写进头注。
    expect(text).not.toContain("找不到出处");
  });

  test("owner 解析不到（上游找不到声明）→ `object`，头注点名", () => {
    const text = renderSlotDefinitions({
      upstream: "@deepseek-ai/dsh-client-ui-sidebar",
      owner: "@morlay/dsh-conversation",
      slots: [
        {
          key: "sidebar.toggle.badge",
          kind: "single",
          scope: "root",
          ownerType: "Record",
          declaredIn: "x",
        },
      ],
    });
    expect(text).toContain("extends SlotPosition<object> {}");
    expect(text).not.toContain("import type");
    expect(text).toContain("// owner 找不到出处 → object：sidebar.toggle.badge");
  });

  test("`/client` 未转出的 owner → 用声明文件相对包根的路径（上游 `./src/*` 通配）", () => {
    const text = renderSlotDefinitions({
      upstream: "@deepseek-ai/dsh-client-ui-sidebar",
      owner: "@morlay/dsh-conversation",
      slots: [
        factWithOwner(
          "SidebarPanelTrailingOwnerProps",
          declarationOf(
            "@deepseek-ai/dsh-client-ui-sidebar",
            "src/client/contract/slots.ts",
            false,
          ),
        ),
      ],
    });
    expect(text).toContain(
      'import type { SidebarPanelTrailingOwnerProps } from "@deepseek-ai/dsh-client-ui-sidebar/src/client/contract/slots.ts";',
    );
    expect(text).toContain("extends SlotPosition<SidebarPanelTrailingOwnerProps> {}");
  });

  test("跨包 owner → 换成那个包的说明符（两个包各一行 import）", () => {
    const text = renderSlotDefinitions({
      upstream: "@deepseek-ai/dsh-client-ui-chat",
      owner: "@morlay/dsh-conversation",
      slots: [
        factWithOwner(
          "ChatNodeOwnerProps",
          declarationOf("@deepseek-ai/dsh-client-ui-chat", "src/client/contract/slots.ts", true),
        ),
        {
          ...factWithOwner(
            "MarkdownDelegateFenceInfo",
            declarationOf(
              "@deepseek-ai/dsh-client-ui-primitives",
              "src/client/markdown/MarkdownDelegate.tsx",
              true,
            ),
          ),
          key: "conversation.chat.markdown.fence",
        },
      ],
    });
    expect(text).toContain(
      'import type { ChatNodeOwnerProps } from "@deepseek-ai/dsh-client-ui-chat/client";',
    );
    expect(text).toContain(
      'import type { MarkdownDelegateFenceInfo } from "@deepseek-ai/dsh-client-ui-primitives/client";',
    );
    expect(text).not.toContain("dsh-client-ui-chat/src");
  });
});

describe("owner 出处解析：哪个包、哪个文件、`/client` 转不转出", () => {
  test("跨包 owner 与 `/client` 未转出的 owner 各走各的说明符", async () => {
    await withUpstream(
      {
        // 位置属于 ui-chat：它的 `/client` 只转出一部分 owner（`ChatNodeOwnerProps`）。
        "packages/client/ui-chat/package.json": packageJsonOf("@deepseek-ai/dsh-client-ui-chat"),
        "packages/client/ui-chat/src/client/index.ts": [
          "export type { ChatNodeOwnerProps } from './contract/slots.ts'",
        ].join("\n"),
        "packages/client/ui-chat/src/client/contract/slots.ts": [
          "export interface ChatNodeOwnerProps { readonly id: string }",
          "export interface SidebarPanelTrailingOwnerProps { readonly wide: boolean }",
          'declare module "@deepseek-ai/dsh-client-ui-slots/client" {',
          "  interface SlotMap {",
          '    "chat.node": { kind: "keyed"; scope: "session"; owner: ChatNodeOwnerProps }',
          '    "chat.fence": { kind: "hoc"; scope: "session"; owner: MarkdownDelegateFenceInfo }',
          '    "sidebar.panellist.trailing": {',
          '      kind: "list"; scope: "root"; owner: SidebarPanelTrailingOwnerProps',
          "    }",
          "  }",
          "}",
        ].join("\n"),
        // owner 声明在**另一个包**（ui-primitives），且它的 `/client` 有转出。
        "packages/client/ui-primitives/package.json": packageJsonOf(
          "@deepseek-ai/dsh-client-ui-primitives",
        ),
        "packages/client/ui-primitives/src/client/index.ts": [
          "export type { MarkdownDelegateFenceInfo } from './markdown/MarkdownDelegate.tsx'",
        ].join("\n"),
        "packages/client/ui-primitives/src/client/markdown/MarkdownDelegate.tsx": [
          "export interface MarkdownDelegateFenceInfo { readonly language: string }",
        ].join("\n"),
      },
      async (upstreamRoot) => {
        const packages = {
          "@deepseek-ai/dsh-client-ui-chat": "packages/client/ui-chat",
          "@deepseek-ai/dsh-client-ui-primitives": "packages/client/ui-primitives",
        };
        const [chatPackage] = await readSlotFacts(upstreamRoot, packages, packages);
        expect(chatPackage?.slots.map((slot) => [slot.key, slot.ownerDeclaration])).toEqual([
          [
            "chat.node",
            {
              upstream: "@deepseek-ai/dsh-client-ui-chat",
              file: "src/client/contract/slots.ts",
              fromClient: true,
            },
          ],
          [
            "chat.fence",
            {
              upstream: "@deepseek-ai/dsh-client-ui-primitives",
              file: "src/client/markdown/MarkdownDelegate.tsx",
              fromClient: true,
            },
          ],
          [
            "sidebar.panellist.trailing",
            {
              upstream: "@deepseek-ai/dsh-client-ui-chat",
              file: "src/client/contract/slots.ts",
              fromClient: false,
            },
          ],
        ]);
      },
    );
  });

  test("跨包 owner 在那个包的 `/client` 没转出 → 走那个包的 `src` 路径（`.tsx` 也算）", async () => {
    await withUpstream(
      {
        "packages/client/ui-chat/package.json": packageJsonOf("@deepseek-ai/dsh-client-ui-chat"),
        "packages/client/ui-chat/src/client/index.ts": "export type {} from './slots.ts'\n",
        "packages/client/ui-chat/src/client/slots.ts": [
          'declare module "@deepseek-ai/dsh-client-ui-slots/client" {',
          "  interface SlotMap {",
          '    "chat.quote": { kind: "keyed"; scope: "session"; owner: SelectionActionOwnerProps }',
          "  }",
          "}",
        ].join("\n"),
        "packages/session/message-quotes/package.json": packageJsonOf(
          "@deepseek-ai/dsh-message-quotes",
        ),
        "packages/session/message-quotes/src/client/index.ts":
          "export type {} from './QuoteSelection.tsx'\n",
        "packages/session/message-quotes/src/client/QuoteSelection.tsx": [
          "export interface SelectionActionOwnerProps { readonly text: string }",
        ].join("\n"),
      },
      async (upstreamRoot) => {
        const packages = {
          "@deepseek-ai/dsh-client-ui-chat": "packages/client/ui-chat",
          "@deepseek-ai/dsh-message-quotes": "packages/session/message-quotes",
        };
        const [chatPackage] = await readSlotFacts(upstreamRoot, packages, packages);
        expect(chatPackage?.slots[0]?.ownerDeclaration).toEqual({
          upstream: "@deepseek-ai/dsh-message-quotes",
          file: "src/client/QuoteSelection.tsx",
          fromClient: false,
        });
      },
    );
  });

  test("解析不到（泛型 / 内联 / 上游没有声明）→ 记 undefined，不写 import", async () => {
    await withUpstream(
      {
        "packages/client/ui-sidebar/package.json": packageJsonOf(
          "@deepseek-ai/dsh-client-ui-sidebar",
        ),
        "packages/client/ui-sidebar/src/client/index.ts":
          "export type {} from './contract/slots.ts'\n",
        "packages/client/ui-sidebar/src/client/contract/slots.ts": [
          'declare module "@deepseek-ai/dsh-client-ui-slots/client" {',
          "  interface SlotMap {",
          '    "sidebar.toggle.badge": { kind: "single"; scope: "root"; owner: Record<never, never> }',
          '    "contextMenu.icon": { kind: "keyed"; scope: "root"; owner: { icon: string } }',
          '    "sidebar.brand.mark": {',
          '      kind: "single"; scope: "root"; owner: MissingOwnerProps',
          "    }",
          "  }",
          "}",
        ].join("\n"),
      },
      async (upstreamRoot) => {
        const packages = { "@deepseek-ai/dsh-client-ui-sidebar": "packages/client/ui-sidebar" };
        const [sidebarPackage] = await readSlotFacts(upstreamRoot, packages, packages);
        const facts = sidebarPackage?.slots ?? [];
        expect(facts.map((slot) => slot.ownerType)).toEqual([
          undefined,
          undefined,
          "MissingOwnerProps",
        ]);
        expect(facts.map((slot) => slot.ownerDeclaration)).toEqual([
          undefined,
          undefined,
          undefined,
        ]);
        const text = renderSlotDefinitions({
          upstream: "@deepseek-ai/dsh-client-ui-sidebar",
          owner: "@morlay/dsh-conversation",
          slots: facts,
        });
        expect(text).not.toContain("import type");
        expect(text).toContain("extends SlotPosition<object> {}");
        // **只有「写了 owner 却拿不到」的进头注**：泛型与内联不是可 import 的名字，同样记上。
        expect(text).toContain("// owner 找不到出处 → object：sidebar.brand.mark");
      },
    );
  });
});

describe("父子边：读 register({ children })、渲染成键 → 位置类", () => {
  test("读 register({ name, children })：常量引用与 spread 也能解析", async () => {
    await withUpstream(
      {
        "packages/a/src/client/slots.ts": [
          'declare module "@deepseek-ai/dsh-client-ui-slots/client" {',
          "  interface SlotMap {",
          '    "root": { kind: "single"; scope: "root" }',
          '    "a.child": { kind: "list"; scope: "root" }',
          '    "a.extra": { kind: "single"; scope: "session" }',
          "  }",
          "}",
        ].join("\n"),
        "packages/a/src/client/apply.ts": [
          "const base = { 'a.child': { kind: 'list', scope: 'root' } } as const",
          "const children = { ...base, 'a.extra': { kind: 'single', scope: 'session' } } as const",
          "export function apply(slots: { register(options: unknown, component?: unknown): void }) {",
          "  slots.register({ name: 'root', children }, () => null)",
          "}",
        ].join("\n"),
      },
      async (upstreamRoot) => {
        const [a] = await readSlotFacts(upstreamRoot, { "@deepseek-ai/dsh-a": "packages/a" });
        expect(a?.slots.find((slot) => slot.key === "root")?.children).toEqual([
          "a.child",
          "a.extra",
        ]);
        // 没有 children 的位置不写这个字段（空数组会让 toEqual 多一格）。
        expect(a?.slots.find((slot) => slot.key === "a.child")).not.toHaveProperty("children");
      },
    );
  });

  test("children 静态解析不出（写成函数调用）→ 抛错", async () => {
    await withUpstream(
      {
        "packages/a/src/client/slots.ts": slotMapOf("root"),
        "packages/a/src/client/apply.ts": [
          "export function apply(slots: { register(options: unknown, component?: unknown): void }, make: () => object) {",
          "  slots.register({ name: 'root', children: make() }, () => null)",
          "}",
        ].join("\n"),
      },
      async (upstreamRoot) => {
        await expect(
          readSlotFacts(upstreamRoot, { "@deepseek-ai/dsh-a": "packages/a" }),
        ).rejects.toThrow(/children 静态解析不出/u);
      },
    );
  });

  test("children 里的键不在 SlotMap（或两个父）→ 抛错", async () => {
    await withUpstream(
      {
        "packages/a/src/client/slots.ts": slotMapOf("root"),
        "packages/a/src/client/apply.ts": [
          "export function apply(slots: { register(options: unknown, component?: unknown): void }) {",
          "  slots.register({ name: 'root', children: { ghost: { kind: 'single', scope: 'root' } } }, () => null)",
          "}",
        ].join("\n"),
      },
      async (upstreamRoot) => {
        await expect(
          readSlotFacts(upstreamRoot, { "@deepseek-ai/dsh-a": "packages/a" }),
        ).rejects.toThrow(/ghost.*不在任何上游 SlotMap 声明里/u);
      },
    );
  });

  test("渲染 children：同承载包引类（跨文件加 import），别的 owner 包跳过并点名", () => {
    const text = renderSlotDefinitions({
      upstream: "@deepseek-ai/dsh-client-ui-layout",
      owner: "@morlay/zephyr-ui",
      fileName: "layout.slots.ts",
      files: new Map([
        ["root", "layout.slots.ts"],
        ["sidebar", "sidebar.slots.ts"],
        ["main", "layout.slots.ts"],
      ]),
      slots: [
        {
          key: "root",
          kind: "single",
          scope: "root",
          declaredIn: "x",
          children: ["sidebar", "main", "conversation.x"],
        },
        { key: "main", kind: "keyed", scope: "root", declaredIn: "x" },
      ],
    });
    expect(text).toContain('import { SidebarSlot } from "./sidebar.slots.ts";');
    expect(text).toContain('"sidebar": SidebarSlot,');
    expect(text).toContain('"main": MainSlot,');
    expect(text).not.toContain("ConversationXSlot");
    expect(text).toContain(
      "// children 跳过（子位置在别的 owner 包或本批未生成）：root → conversation.x",
    );
  });

  test("位置目录的 index.ts：按文件名排序转出", () => {
    const text = renderSlotIndex(["b.slots.ts", "a.slots.ts"]);
    expect(text).toContain('export * from "./a.slots.ts";\nexport * from "./b.slots.ts";');
    expect(text).toContain("@generated by @local/contract-generator");
  });
});

describe("撞了就红：同包撞类名 / 重复键", () => {
  test("同一个上游包里两个键推出同一个类名 → 抛错（不许写两份同名类）", () => {
    expect(() =>
      renderSlotDefinitions({
        upstream: "@deepseek-ai/dsh-client-ui-chat",
        owner: "@morlay/dsh-conversation",
        slots: [
          { key: "chat.a.b", kind: "single", scope: "root", declaredIn: "x" },
          { key: "chat.a-b", kind: "single", scope: "root", declaredIn: "x" },
        ],
      }),
    ).toThrow(/撞类名/u);
  });

  test("同一个键被两处声明 → 读取阶段就抛错（上游运行期 already declared）", async () => {
    await withUpstream(
      {
        "packages/a/src/client/slots.ts": slotMapOf("shared.key"),
        "packages/b/src/client/slots.ts": slotMapOf("shared.key"),
      },
      async (upstreamRoot) => {
        await expect(
          readSlotFacts(upstreamRoot, {
            "@deepseek-ai/dsh-a": "packages/a",
            "@deepseek-ai/dsh-b": "packages/b",
          }),
        ).rejects.toThrow(/shared\.key.*重复声明/u);
      },
    );
  });
});

describe("全量对照：生成物的键集与 children 边跟上游声明对得上", () => {
  test("上游 SlotMap 的每个键都产出一个位置类（键集从声明原文独立抽），children 边逐条一致", async () => {
    const slotMap = [
      'declare module "@deepseek-ai/dsh-client-ui-slots/client" {',
      "  interface SlotMap {",
      '    "root": { kind: "single"; scope: "root" }',
      '    "a.child": { kind: "list"; scope: "root" }',
      '    "a.extra": { kind: "single"; scope: "session" }',
      "  }",
      "}",
    ].join("\n");
    await withUpstream(
      {
        "packages/a/src/client/slots.ts": slotMap,
        "packages/a/src/client/apply.ts": [
          "const base = { 'a.child': { kind: 'list', scope: 'root' } } as const",
          "const children = { ...base, 'a.extra': { kind: 'single', scope: 'session' } } as const",
          "export function apply(slots: { register(options: unknown, component?: unknown): void }) {",
          "  slots.register({ name: 'root', children }, () => null)",
          "}",
        ].join("\n"),
      },
      async (upstreamRoot) => {
        const [a] = await readSlotFacts(upstreamRoot, { "@deepseek-ai/dsh-a": "packages/a" });
        const slots = a?.slots ?? [];
        // oracle 独立于 `readSlotFacts`：直接从上游声明原文里按键名抽键集。
        const declared = [...slotMap.matchAll(/^\s*"([^"]+)":\s*\{/gmu)]
          .map((match) => match[1] ?? "")
          .sort();
        expect(slots.map((slot) => slot.key).sort()).toEqual(declared);
        // 生成物：一键一类，不多不少（`classNameOf` 是键 → 类名的唯一规则）。
        const text = renderSlotDefinitions({
          upstream: "@deepseek-ai/dsh-a",
          owner: "@morlay/zephyr-ui",
          fileName: "a.slots.ts",
          files: new Map(slots.map((slot) => [slot.key, "a.slots.ts"])),
          slots,
        });
        const rendered = [...text.matchAll(/export abstract class (\w+) extends/gmu)].map(
          (match) => match[1] ?? "",
        );
        expect(rendered).toHaveLength(declared.length);
        expect([...rendered].sort()).toEqual(declared.map((key) => classNameOf(key)).sort());
        // children 边：父键 → 子键（spread 展开后的顺序也算上）与 `register({ children })` 一致。
        expect(slots.find((slot) => slot.key === "root")?.children).toEqual(["a.child", "a.extra"]);
      },
    );
  });
});
