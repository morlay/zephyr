// 判据（票 17）：布局行注册 `sidebar.left.toggle`——目录里有它、绑键与上游一致（桌面主键 + Web 加 alt）、
// 显示名走 `shortcuts.layout` 字典的 `toggle` 键；`resolve` 在非 `sidebar` 弹层放行（`pass`）、否则
// `handled` 并 `run`；卸载即撤销（重装两次不报重复 id）；命令 id 的铸点不写 `as`。
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { onTestFinished } from "vitest";
import { ShortcutCommandIdOf, ShortcutsClient } from "@morlay/zephyr-ui/contract";
import { provideUi } from "../provide.ts";
import { SIDEBAR_TOGGLE_COMMAND, sidebarToggleCommand } from "../layout/shortcuts.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** 一次装配的结果。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly shortcuts: ShortcutsClient;
}

/**
 * 装配一套 UI 链（布局行在内）。
 * @returns 装配与 `shortcuts` 契约面。
 */
async function mountApp(): Promise<Mounted> {
  // 设备平台固定成 macOS（Web 档 `web:macos`）：缺省绑键按平台解析（`web:linux` 不给侧栏切换键），
  // 不钉平台的话 Linux CI 上 `keys` 就是空的（`navigator.platform` 判成 linux）。
  const device = Object.getOwnPropertyDescriptor(navigator, "platform");
  Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
  onTestFinished(() => {
    if (device === undefined) delete (navigator as { platform?: string }).platform;
    else Object.defineProperty(navigator, "platform", device);
  });
  const app = await bootstrapApplication({
    providers: [ConfigFormsStub, RemoteStub, ...provideUi()],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose());
  return { app, shortcuts: app.get(ShortcutsClient) };
}

/**
 * 目录里 `sidebar.left.toggle` 的那一条。
 * @param shortcuts - `shortcuts` 契约面。
 * @returns 目录条目，或 `undefined`。
 */
function toggleEntryOf(shortcuts: ShortcutsClient) {
  return shortcuts.catalog.getSnapshot().find((entry) => entry.id === SIDEBAR_TOGGLE_COMMAND);
}

describe("布局行注册的侧栏切换快捷键（`sidebar.left.toggle`）", () => {
  test("装配后目录里有它：别名、绑键、显示名都来自布局行", async () => {
    const { shortcuts } = await mountApp();
    const entry = toggleEntryOf(shortcuts);
    expect(entry, "目录里应有 sidebar.left.toggle").toBeDefined();
    expect(entry?.aliases).toContain("sidebar");
    expect(entry?.aliases).toContain("toggle left sidebar");
    expect(entry?.keys.length, "绑键表非空").toBeGreaterThan(0);
    expect(entry?.label, "显示名是字典文案（不是裸 id）").not.toBe(SIDEBAR_TOGGLE_COMMAND);
    expect(entry?.label.length).toBeGreaterThan(0);
  });

  test("`resolve`：非 `sidebar` 弹层放行（`pass`），否则 `handled` 并 `run`", () => {
    let ran = 0;
    const command = sidebarToggleCommand({
      label: () => "展开／收起左侧栏",
      run: () => {
        ran += 1;
      },
    });
    expect(command.regions).toEqual(["page", "editable"]);
    expect(command.modals).toEqual(["sidebar"]);
    const context = { region: "page" as const, target: null };
    expect(command.resolve({ ...context, modal: "settings" })).toEqual({ status: "pass" });
    expect(command.resolve({ ...context, modal: "sidebar" }).status).toBe("handled");
    const handled = command.resolve({ ...context, modal: null });
    expect(handled.status).toBe("handled");
    if (handled.status === "handled") handled.run();
    expect(ran).toBe(1);
  });

  test("卸载即撤销注册：目录里没有它，重装两次不报重复 id", async () => {
    const first = await mountApp();
    expect(toggleEntryOf(first.shortcuts)).toBeDefined();
    await first.app.dispose();
    expect(toggleEntryOf(first.shortcuts), "卸载后目录里没有它").toBeUndefined();

    const second = await mountApp();
    expect(toggleEntryOf(second.shortcuts), "重装成功（不报重复 id）").toBeDefined();
  });

  test("命令 id 的铸点：空串抛、非空给品牌 id", () => {
    expect(ShortcutCommandIdOf(SIDEBAR_TOGGLE_COMMAND)).toBe(SIDEBAR_TOGGLE_COMMAND);
    expect(() => ShortcutCommandIdOf("")).toThrow();
  });
});
