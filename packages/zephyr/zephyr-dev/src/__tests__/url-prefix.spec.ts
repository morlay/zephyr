/**
 * vite URL 空间的前缀收敛：对外一律 `/_zephyr/`（就是 vite 的 `base`）。
 *
 * 浏览器只看得到一个前缀（`/_zephyr/@vite/client`、`/_zephyr/@fs/…`、`/_zephyr/@id/…`），而 vite 自己的
 * URL 空间是 `/@…`：交给 vite 的地址先剥 base（`stripZephyrBase`——vite 会按 base 再拼一次），入站归一
 * 认两种写法（`stripZephyrPrefix`），且不剥 `/_zephyr/@modules`（联邦资源）与 `/_zephyr/hmr`。
 */
import { describe, expect, test } from "@morlay/zephyr/testing";
import { FEDERATION_PREFIX, HMR_PATH } from "../internal/hmr-path.ts";
import { stripZephyrBase, stripZephyrPrefix } from "@morlay/zephyr-dev/testing";

describe("vite URL 空间的前缀收敛", () => {
  test("入站归一：`/_zephyr/@fs|@vite|@id/…` 剥回 vite 的 `/@…`", () => {
    expect(stripZephyrPrefix("/_zephyr/@fs/tmp/a.ts")).toBe("/@fs/tmp/a.ts");
    expect(stripZephyrPrefix("/_zephyr/@vite/client")).toBe("/@vite/client");
    expect(stripZephyrPrefix("/_zephyr/@id/__x00__rows")).toBe("/@id/__x00__rows");
  });

  test("入站归一：联邦、HMR 与页面路径原样（不误伤）", () => {
    for (const url of [
      FEDERATION_PREFIX,
      `${FEDERATION_PREFIX}/react@18/index.js`,
      HMR_PATH,
      "/",
      "/index.html",
      "/api/remote.mux",
    ]) {
      expect(stripZephyrPrefix(url), url).toBe(url);
    }
  });

  test("交给 vite 的地址先剥 base（vite 会按 base 再拼一次）", () => {
    expect(stripZephyrBase("/_zephyr/@modules/react@18/index.js")).toBe(
      "/@modules/react@18/index.js",
    );
    expect(stripZephyrBase("/_zephyr/@fs/tmp/a.ts")).toBe("/@fs/tmp/a.ts");
    expect(stripZephyrBase("/@fs/tmp/a.ts"), "没有 base 的原样").toBe("/@fs/tmp/a.ts");
  });
});
