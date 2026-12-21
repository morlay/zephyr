// 整理的分步与阶段日志：每步起止各一条 info，结束那条带耗时与数字；`vacuum: false` 跳过 VACUUM。
//
// 为什么要有它：6 GB 库上 VACUUM 是分钟级，用户「以为卡死」正是因为没有阶段可见性。
// 判据见 `.agents/designs/20261209-失败面、并发与维护.md` 的「行为与边界」1-4（收敛动作与阶段日志）。
import { Logger } from "@morlay/zephyr";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "vitest";
import { mount } from "../../__tests__/support/base.ts";

// 收集日志面：装配把它注入给持久化行（`mountRows` 的 `services` 是建行之前就发布的值条目）。
function logCollector(): { logger: Record<string, unknown>; lines: string[] } {
  const lines: string[] = [];
  const record =
    (level: string) =>
    (message: unknown): void => {
      lines.push(level + ": " + String(message));
    };
  return {
    lines,
    logger: {
      debug: record("debug"),
      info: record("info"),
      warn: record("warn"),
      error: record("error"),
      enabled: () => true,
    },
  };
}

describe("整理的分步与阶段日志", () => {
  test("四步各起止一条 info；报告带 durations，VACUUM 那步有耗时", async () => {
    const { logger, lines } = logCollector();
    const mounted = await mount({ services: [{ provide: Logger, useValue: logger }] });
    try {
      // VACUUM 默认不跑：这里显式要它，才看得到 checkpoint + vacuum 两步。
      const report = await asRdbStore(mounted.persistence).organize(undefined, { vacuum: true });

      for (const label of [
        "迁移",
        "孤儿会话",
        "物化继承",
        "收桥接行",
        "孤儿事件",
        "孤儿附件",
        "统计重建",
        "WAL checkpoint",
        "VACUUM",
      ]) {
        expect(
          lines.filter((line) => line.startsWith("info: 整理：" + label + " 开始")),
        ).toHaveLength(1);
        expect(
          lines.filter((line) => line.startsWith("info: 整理：" + label + " 完成")),
        ).toHaveLength(1);
      }
      // 完成行带数字与耗时。
      expect(lines.find((line) => line.startsWith("info: 整理：孤儿会话 完成"))).toMatch(
        /\d+ 个，用时 \d+ ms/u,
      );
      expect(lines.find((line) => line.startsWith("info: 整理：孤儿事件 完成"))).toMatch(
        /\d+ 条，用时 \d+ ms/u,
      );
      expect(lines.find((line) => line.startsWith("info: 整理：孤儿附件 完成"))).toMatch(
        /\d+ 个，用时 \d+ ms/u,
      );

      expect(report.durations).toBeDefined();
      expect(report.durations?.vacuum ?? 0, "VACUUM 有耗时").toBeGreaterThanOrEqual(0);
      expect(Object.keys(report.durations ?? {}).sort()).toEqual([
        "attachments",
        "checkpoint",
        "events",
        "materialize",
        "migrations",
        "prune",
        "sessions",
        "stats",
        "vacuum",
      ]);
      // 事件与附件是**两个独立的数**（不是一格合计）。
      expect(typeof report.durations?.["events"]).toBe("number");
      expect(typeof report.durations?.["attachments"]).toBe("number");
    } finally {
      await mounted.dispose();
    }
  });

  test("默认不跑 VACUUM：日志里是「跳过」，报告里 checkpoint / vacuum 都是 0 毫秒", async () => {
    const { logger, lines } = logCollector();
    const mounted = await mount({ services: [{ provide: Logger, useValue: logger }] });
    try {
      const report = await asRdbStore(mounted.persistence).organize();

      expect(lines.filter((line) => line.startsWith("info: 整理：VACUUM 开始"))).toHaveLength(0);
      expect(lines.filter((line) => line.includes("整理：VACUUM 跳过"))).toHaveLength(1);
      expect(report.durations?.vacuum).toBe(0);
      expect(report.durations?.checkpoint).toBe(0);
      // 前三步照常。
      expect(lines.filter((line) => line.startsWith("info: 整理：统计重建 完成"))).toHaveLength(1);
    } finally {
      await mounted.dispose();
    }
  });
});
