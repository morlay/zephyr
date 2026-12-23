// 判据（票 19）：`@morlay/zephyr-ui/slots` 这个出口只有位置定义（位置类与条目身份常量）——
// Node 侧（不经浏览器打包链）能直接 import，且不引 `./ui` barrel（那会拖 CSS Modules 与 React）。
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import * as slots from "@morlay/zephyr-ui/slots";

describe("位置类出口 `@morlay/zephyr-ui/slots`", () => {
  test("拿到位置类与条目身份常量", () => {
    expect(typeof slots.SettingsSectionSlot).toBe("function");
    expect(typeof slots.MainSlot).toBe("function");
    expect(typeof slots.RootSlot).toBe("function");
    expect(slots.SettingsSectionEntries.models).toBe("models");
  });
});
