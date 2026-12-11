// 标题的来源只有两处：data 面写路径维护的 `t_sessions` 列（`titleOfEventData` 解析事件、rewind 收回），
// 以及 `title` 投影的检查点行。0.3.0 起本包的投影缓存只交行、不再自己跑视图，
// 「检查点行缺标题时用会话表的列兜底」那条读取门面（`cachedSnapshot`）随上游一起删掉——
// 冷读的标题一律来自 `title` 投影行，这里钉住列那半的解析。
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { titleOfEventData } from "@morlay/session-rdb";

describe("session title as session data", () => {
  test("extracts titles from current and legacy event shapes", () => {
    expect(titleOfEventData('{"type":"session/title","data":{"title":"当前"}}')).toBe("当前");

    expect(titleOfEventData('{"title":"旧世代","messageSeqs":[1]}')).toBe("旧世代");
    expect(titleOfEventData('{"data":{}}')).toBeUndefined();
    expect(titleOfEventData("not json")).toBeUndefined();
  });
});
