// 推荐后缀解析（node 环境）：后缀去没去掉、推荐标记对不对、没有后缀的原样返回。

import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { recommendedLabelOf } from "../recommended-label.ts";

describe("推荐选项后缀", () => {
  test("带后缀：去掉后缀并标推荐（半角 / 全角 / 英文同一档）", () => {
    expect(recommendedLabelOf("发布 (推荐)")).toEqual({ label: "发布", recommended: true });
    expect(recommendedLabelOf("发布（推荐）")).toEqual({ label: "发布", recommended: true });
    expect(recommendedLabelOf("Ship (recommended)")).toEqual({
      label: "Ship",
      recommended: true,
    });
  });

  test("没后缀：原样返回、不标推荐（中间提到推荐不算后缀）", () => {
    expect(recommendedLabelOf("先别发")).toEqual({ label: "先别发", recommended: false });
    expect(recommendedLabelOf("推荐先看这里")).toEqual({
      label: "推荐先看这里",
      recommended: false,
    });
  });
});
