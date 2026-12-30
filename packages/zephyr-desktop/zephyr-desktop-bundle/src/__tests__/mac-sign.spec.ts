import { describe, expect, test } from "@morlay/zephyr/testing";
import { adHocSignCommandOf } from "../mac-sign.ts";

describe("macOS 产物的 ad-hoc 签名", () => {
  test("macOS：完整 ad-hoc 签名（不带 linker 签名，绑定 Info.plist）", () => {
    expect(adHocSignCommandOf("/out/Demo.app", "darwin")).toEqual({
      command: "codesign",
      args: ["--force", "--deep", "--sign", "-", "/out/Demo.app"],
    });
  });

  test("非 macOS：不签", () => {
    expect(adHocSignCommandOf("C:/out/Demo", "win32")).toBeUndefined();
    expect(adHocSignCommandOf("/out/Demo", "linux")).toBeUndefined();
  });
});
