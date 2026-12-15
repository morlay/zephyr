// 判据：转换器把上游 client 入口拆成我们的行（slots / locale 走位置类与字典类，其余行为逐字保留），
// 认不出的调用形状一律抛错。
import { describe, expect, test } from "vitest";
import { convertClientEntry, type ConvertedSymbol } from "../convert.ts";

const symbol = (className: string, specifier: string): ConvertedSymbol => ({
  className,
  specifier,
});

const source = [
  "import type { Context } from '@deepseek-ai/cordis'",
  "import type { SyncedConfig } from '@deepseek-ai/dsh-client-config/types'",
  "import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'",
  "import { FileDragFeedback } from './feedback.tsx'",
  "import { FileTransfers } from './transfers.ts'",
  "import { dictionaries } from './locales.ts'",
  "",
  "declare module '@deepseek-ai/dsh-client-ui-slots/client' {",
  "  interface SlotMap { 'shell.overlay': { kind: 'list'; scope: 'root' } }",
  "}",
  "export const inject = ['slots', 'locale', 'shortcuts']",
  "export function apply(ctx: Context, config: SyncedConfig<DemoConfig>): void {",
  "  const failure = createSnapshotStore<string | null>(null)",
  "  const budget = config.budget.get()",
  "  const t = ctx.locale.bind('fileDrag')",
  "  ctx.effect(() => ctx.locale.register('fileDrag', dictionaries), 'file drag: locale')",
  "  ctx.effect(() => { return () => failure.set(null) }, 'file drag: lifetime')",
  "  ctx.slots.inject('shell.overlay', () => ctx.slots.register({",
  "    name: 'shell.overlay', id: 'file-drag.feedback', locale: 'fileDrag',",
  "    inject: () => ({ hooks: { failure }, catalog: ctx.shortcuts.catalog }),",
  "  }, FileDragFeedback))",
  "}",
].join("\n");

const input = {
  upstream: "@deepseek-ai/dsh-client-ui-file-drag",
  source,
  sourcePath: "src/client/index.ts",
  className: "FileDragConverted",
  positions: {
    "shell.overlay": symbol("ShellOverlaySlot", "../slots/dsh-client-ui-layout.slots.ts"),
  },
  factories: {},
  dictionaries: {
    fileDrag: symbol("FileDragDictionary", "../locales/dsh-client-ui-file-drag.locales.ts"),
  },
  contracts: { shortcuts: symbol("ShortcutsClient", "@morlay/zephyr-ui/contract") },
  configHelper: symbol("fixedSyncedConfig", "../synced-ref.ts"),
};

describe("client 入口转换器", () => {
  test("拆掉 declare module / inject，apply 变成行类的 onInit", () => {
    const out = convertClientEntry(input);
    expect(out.removedModules).toEqual(["@deepseek-ai/dsh-client-ui-slots/client"]);
    expect(out.injected).toEqual(["slots", "locale", "shortcuts"]);
    expect(out.registered).toEqual(["shell.overlay"]);
    expect(out.text).toContain("export class FileDragConvertedBehavior implements OnInit {");
    expect(out.text).toContain(
      "export class FileDragFeedbackSeat extends SlotSeat<typeof ShellOverlaySlot> {",
    );
    expect(out.text).not.toContain("declare module '@deepseek-ai");
    expect(out.text).not.toContain("export const inject");
    // 分层：行为类不出现 slots / locale 的注册声明，贡献类依赖行为单例。
    expect(out.text).toContain("private readonly behavior = inject(FileDragConvertedBehavior);");
    expect(out.text).toContain("readonly shortcuts = inject(ShortcutsClient);");
    expect(out.text).toContain('this.config = this.rowConfig ?? fixedSyncedConfig(["budget"]);');
  });

  test("slots / locale 交互翻成位置类与字典类，其余行为逐字保留", () => {
    const out = convertClientEntry(input);
    expect(out.text).toContain("get t() { return this.locale.bind(FileDragDictionary); }");
    // 字典注册不在转换产物里（字典类自带 locales 数据，机制自动注册）。
    expect(out.text).not.toContain("locale.register");
    expect(out.text).toContain("@Seat(ShellOverlaySlot, { entry: { id: 'file-drag.feedback' } })");
    expect(out.text).toContain(
      "export class FileDragFeedbackSeat extends SlotSeat<typeof ShellOverlaySlot> {",
    );
    expect(out.text).toContain("return FileDragFeedback;");
    expect(out.text).toContain("protected override seatLocale() {");
    expect(out.text).toContain("return FileDragDictionary;");
    expect(out.text).toContain("catalog: this.behavior.shortcuts.catalog");
    expect(out.text).toContain("readonly failure = createSnapshotStore<string | null>(null);");
    expect(out.text).toContain(
      "ctx.effect(() => { return () => this.failure.set(null) }, 'file drag: lifetime')",
    );
  });

  test("相对 import 改写成上游包的 src 子路径，并 import 用到的位置 / 字典 / 契约类", () => {
    const out = convertClientEntry(input);
    expect(out.text).toContain(
      'from "@deepseek-ai/dsh-client-ui-file-drag/src/client/feedback.tsx"',
    );
    expect(out.text).toContain(
      'import { ShellOverlaySlot } from "../slots/dsh-client-ui-layout.slots.ts";',
    );
    expect(out.text).toContain(
      'import { FileDragDictionary } from "../locales/dsh-client-ui-file-drag.locales.ts";',
    );
    expect(out.text).toContain("Seat");
    expect(out.text).toContain("SlotSeat");
    expect(out.text).toContain("ShortcutsClient");
  });

  test("未知位置的 register 直接抛错", () => {
    expect(() => convertClientEntry({ ...input, positions: {} })).toThrow(
      /shell\.overlay 没有对应的位置类/u,
    );
  });

  test("未知字典命名空间直接抛错", () => {
    expect(() => convertClientEntry({ ...input, dictionaries: {} })).toThrow(
      /字典命名空间 fileDrag 没有对应的字典类/u,
    );
  });

  test("认不出的 slots 调用形状直接抛错", () => {
    const weird = source.replace(
      "ctx.effect(() => { return () => failure.set(null) }, 'file drag: lifetime')",
      "ctx.slots.snapshot('root')",
    );
    expect(() => convertClientEntry({ ...input, source: weird })).toThrow(
      /认不出的 slots\.snapshot 调用/u,
    );
  });

  test("slots.inject 的键与 register 的 name 不一致直接抛错", () => {
    const mismatch = source.replace(
      "ctx.slots.inject('shell.overlay'",
      "ctx.slots.inject('other.key'",
    );
    expect(() => convertClientEntry({ ...input, source: mismatch })).toThrow(/两处不一致/u);
  });
});
