// 会话行尾那一格相对时间的分档：分档规则住在这里，所以两个页面给同一个会话的措辞一致；
// 文案仍在各自的字典里（`time.now` / `time.minutes` …）。纯函数，不碰 DOM、不碰 React。

/** 相对时间落在哪一档。 */
export type RelativeTimeUnit = "now" | "minutes" | "hours" | "days" | "months" | "years";

/** 结构化的相对时间：哪一档 + 数量（`now` 档的数量恒为 0）。 */
export interface RelativeTime {
  unit: RelativeTimeUnit;
  n: number;
}

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

/**
 * 紧凑的相对时间分档（英文读作 now / 5min / 3h / 2d / 4mo / 1y）。
 * @param at - 那个时刻的 epoch 毫秒。
 * @param now - 当前 epoch 毫秒（由调用方注入：渲染期读时钟会让组件不纯）。
 * @returns 这一行该显示的档位与数量。
 */
export function relativeTime(at: number, now: number): RelativeTime {
  const diff = Math.max(0, now - at);
  if (diff < MINUTE) return { unit: "now", n: 0 };
  if (diff < HOUR) return { unit: "minutes", n: Math.floor(diff / MINUTE) };
  if (diff < DAY) return { unit: "hours", n: Math.floor(diff / HOUR) };
  if (diff < 30 * DAY) return { unit: "days", n: Math.floor(diff / DAY) };
  if (diff < 365 * DAY) return { unit: "months", n: Math.floor(diff / (30 * DAY)) };
  return { unit: "years", n: Math.floor(diff / (365 * DAY)) };
}
