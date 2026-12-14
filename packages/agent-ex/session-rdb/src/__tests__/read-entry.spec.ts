// 读一个会话的日志行**只有一个入口**（`data/store/log-read.ts`），继承会话的「父段 + 自己的段」在它里面拼。
//
// 判据两条：① 查询面与读路径不再各自调读模型取行（结构，按源码扫）；
// ② 六个入口读同一个 fork 出来的子会话都给同一份前缀（行为，父段与自己的段跨段取行）。
// 见 `.agents/standards/READ_PATH.md` 与 `.scratch/session-rdb-v4-施工计划.md` 的 M4。
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SessionId, SessionSeq } from "@morlay/dsh-session/contract";
import { SessionQuery } from "@morlay/dsh-session/contract";
import { turnLog } from "@morlay/dsh-session/testing";
import { describe, expect, test } from "vitest";
import { onTestFinished } from "vitest";
import { rdbOf } from "./support/impl.ts";
import { startHarness } from "./support/host.ts";

// 本包的源码根（用例从包根跑，`src` 与它同级）。
const SOURCE_ROOT = join(import.meta.dirname, "..");

async function sourceOf(relative: string): Promise<string> {
  return await readFile(join(SOURCE_ROOT, relative), "utf8");
}

describe("读入口收敛", () => {
  test("查询面与读路径不再自己调读模型取事件行（只有 log-read 一处）", async () => {
    // 取行口：整段 / 条件 / 坐标。这三条只要在这两个文件里出现，就是「同一个会话第二种读法」。
    const forbidden = /\.(getEventRows|selectEventRows|selectEventMetas)\(/;
    const offenders: string[] = [];
    for (const file of ["admin/query.ts", "data/store/read-path.ts"]) {
      if (forbidden.test(await sourceOf(file))) offenders.push(file);
    }
    expect(offenders, "这些文件自己调了读模型取行").toEqual([]);
    // 入口本身只有一处实现。
    expect(await sourceOf("data/store/log-read.ts")).toMatch(/export function createLogRead\(/);
  });

  test("六个入口读同一个 fork 子会话：父段与自己的段都读得到", async () => {
    const harness = await startHarness();
    onTestFinished(() => harness.dispose());
    const parent = await harness.createSession(SessionId("p"), {
      seed: [...turnLog(0, 1), ...turnLog(6, 2)],
    });
    await harness.sessionStore.flush(parent);
    const child = await harness.createSession(SessionId("c"), {
      forkFrom: parent,
      at: SessionSeq(11),
    });
    await harness.sessionStore.flush(child);

    const persistence = rdbOf(harness.app);
    const query = harness.app.get(SessionQuery);
    const all = Array.from({ length: child.seq }, (_value, index) => index);

    // ① 整段读（`load` → 读路径 → 读入口）：父段 + 自己的段。
    const loaded = await persistence.load(SessionId("c"));
    expect(loaded.events.map((event) => event.seq)).toEqual(all);

    // ② 增量读：`readFrom(12)` 只给切点之后（自己的段）。
    const from = await persistence.readFrom(SessionId("c"), 12);
    expect(from.events.map((event) => event.seq)).toEqual([12]);

    // ③ 事件窗口：跨段（3..7 里 3..5 在父段、6..7 在自己的段），一次读出来。
    const window = await query.readEvent({
      sessionId: SessionId("c"),
      seq: SessionSeq(5),
      before: 2,
      after: 2,
    });
    expect(window.events.map((event) => event.seq)).toEqual([3, 4, 5, 6, 7]);
    expect(window.endSeq).toBe(7);

    // ④ 事件列表（窄读，只取坐标）：整段都看得到。
    const records = await query.listEvents(SessionId("c"));
    expect(records.map((record) => record.seq)).toEqual(all);

    // ⑤ 事件筛选：命中**父段**里的两条消息（seq 2 用户 / 3 助手；前缀不在自己的桥接行里，
    // 靠读入口拼进来；没文本的行不进结果）。
    const documents = await query.filterEvents(SessionId("c"), [{ kind: "seq", from: 2, to: 3 }]);
    expect(documents.map((document) => document.seq)).toEqual([2, 3]);

    // ⑥ 窗口观察（观察缓存那条路）：窗口落在父段里也给得出来。
    using windowed = await query.observeSession(SessionId("c"), {
      projectionMode: "none",
      window: { fromSeq: 0, toSeq: 6 },
    });
    // oxlint-disable-next-line typescript/no-deprecated -- 用例钉的就是观测载荷里的 events;上游新面待迁移。
    expect(windowed.events.map((event) => event.seq)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
