// 钉一条事实：**契约面不转出上游类型**。
//
// 上游包的导出面里混着 cordis 插件协议（`name` / `inject` / `apply` / `Config`），
// 而契约面该 1:1 投影上游的**服务面**，不当类型中转站——消费方要类型就直连上游。
import { describe, expect, test } from "vitest";
import { renderTypeReexports } from "../render.ts";

describe("契约面转出", () => {
  test("一条都不转出（只有 brand 走 *.brand.ts）", () => {
    expect(renderTypeReexports()).toEqual([]);
  });
});
