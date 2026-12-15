// 行为层（node）：相对时间分档。不碰 DOM、不碰 React。

import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { relativeTime } from "../relative-time.ts";

const NOW = 1_700_000_000_000;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("相对时间分档", () => {
  test("不到一分钟是 now（数量恒为 0）；未来时刻也落 now", () => {
    expect(relativeTime(NOW - 30_000, NOW)).toEqual({ unit: "now", n: 0 });
    expect(relativeTime(NOW + 60_000, NOW)).toEqual({ unit: "now", n: 0 });
  });

  test("分钟 / 小时 / 天 各取整到下限", () => {
    expect(relativeTime(NOW - 5 * MIN - 59_000, NOW)).toEqual({ unit: "minutes", n: 5 });
    expect(relativeTime(NOW - 3 * HOUR - 59 * MIN, NOW)).toEqual({ unit: "hours", n: 3 });
    expect(relativeTime(NOW - 2 * DAY - 23 * HOUR, NOW)).toEqual({ unit: "days", n: 2 });
  });

  test("月按 30 天、年按 365 天分档，边界落在下一档", () => {
    expect(relativeTime(NOW - 29 * DAY, NOW)).toEqual({ unit: "days", n: 29 });
    expect(relativeTime(NOW - 30 * DAY, NOW)).toEqual({ unit: "months", n: 1 });
    expect(relativeTime(NOW - 364 * DAY, NOW)).toEqual({ unit: "months", n: 12 });
    expect(relativeTime(NOW - 365 * DAY, NOW)).toEqual({ unit: "years", n: 1 });
  });
});
