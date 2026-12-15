// 判据：root 标准源（`@RootStandard` 行）**单独存在**（不声明 scope）时，root 组件仍拿得到 `useSessions`。
//
// 这条保护所有只用 root 贡献的行：`useSessions` / `useSessionStatus` 这类绑定拿不到时，
// 症状是 `useSessions is not a function`，与「接缝没接对」长得一样但根因完全不同。
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { vi } from "vitest";
import {
  SlotsClient as Slots,
  UiRendererClient,
  isRecord,
  propertyOf,
} from "@morlay/zephyr-ui/contract";
import { provideUi } from "../provide.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { provideAbsentScope } from "../../testing/absent-scope.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

describe("root 标准源可以单独声明", { timeout: 30_000 }, () => {
  test("root 标准源行不带 scope 时，root 组件仍拿得到 useSessions", async () => {
    const errors: string[] = [];
    const consoleError = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    });
    document.body.innerHTML = '<div id="root"></div>';
    const container = document.getElementById("root");
    if (container === null) throw new Error("夹具缺 #root");
    const app = await bootstrapApplication({
      providers: [
        ConfigFormsStub,
        RemoteStub,
        ...provideUi(),
        ...provideAbsentScope(),
        RootStandardFallback,
      ],
      timeoutMs: 20_000,
    });
    let unmount: (() => void) | undefined;
    try {
      const slots = app.get(Slots);
      const tree: unknown = slots.renderSlot("root", {});
      const props = propertyOf(tree, "props");
      process.stderr.write(
        "[probe] root kit keys=" + Object.keys(isRecord(props) ? props : {}).join(",") + "\n",
      );
      unmount = app.get(UiRendererClient).mount(container);
      await vi.waitFor(
        () => {
          expect(container.innerHTML).toContain("data-shell-overlay");
        },
        { timeout: 15_000, interval: 20 },
      );
      expect(
        errors.filter((message) => /useSessions is not a function/.test(message)),
      ).toHaveLength(0);
    } finally {
      unmount?.();
      consoleError.mockRestore();
      await app.dispose();
    }
  });
});
