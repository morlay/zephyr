// 本部署的 roster（`AgentPresetsStub`）**extends 契约**（红线④：投影契约上游有的一条不缺）。
//
// 判据三条：
// - **实现面完整**：上游 `AgentPresets` 的每个抽象成员这里都有实现（缺一个就编译不过；`tsc` 是这条的牙）；
// - **读得出的是真的**：`remoteExportList` 只回本部署那一份；`readDocument` / `register` / `recompose` 抛
//   点名原因的错误（本部署没有 Loader，没有 declarative 组成）——不编假数据回去；
// - **令牌不变**：它仍然是 `agentPresets` 这个名字上的那个实例（`@Injectable()` 让契约的元数据沿原型链传下来），
//   所以 `inject(AgentPresets)` 与上游按名读的 `ctx.get('agentPresets')` 拿到同一个东西。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { AgentPresets } from "../contract/index.ts";
import { AgentPresetsStub, DEPLOYMENT_PRESET_ID } from "../agent-presets.stub.ts";

describe("本部署的 agent preset roster", () => {
  test("就是契约的实现（`extends AgentPresets`），默认 preset 是部署那一个", () => {
    const roster = new AgentPresetsStub();
    expect(roster, "必须是契约的实例：否则 `inject(AgentPresets)` 拿不到它").toBeInstanceOf(
      AgentPresets,
    );
    expect(roster.defaultId).toBe(DEPLOYMENT_PRESET_ID);
    expect(roster.config.default, "部署级默认就是 roster 里那一个").toBe(DEPLOYMENT_PRESET_ID);
    expect(roster.presetForSession({}), "没记 preset 的会话走部署默认").toBe(DEPLOYMENT_PRESET_ID);
    expect(
      roster.presetForSession({ header: { agentPreset: "other" } }),
      "记了就以会话 header 为准",
    ).toBe("other");
  });

  test("`remoteExportList` 只回本部署那一份，并标成默认", async () => {
    const roster = new AgentPresetsStub();
    expect(await roster.remoteExportList()).toEqual({
      presets: [
        {
          id: DEPLOYMENT_PRESET_ID,
          name: "PTC",
          description: "本部署固定的一份行清单",
          isDefault: true,
        },
      ],
    });
  });

  test("`readDocument`：本部署没有 declarative 组成，抛点名原因的错误", async () => {
    const roster = new AgentPresetsStub();
    await expect(roster.readDocument(DEPLOYMENT_PRESET_ID)).rejects.toThrow(
      /没有 entry-list 组成文档/u,
    );
    await expect(roster.readDocument(DEPLOYMENT_PRESET_ID)).rejects.toThrow(
      /dsh-agent-preset-registry/u,
    );
    // 不认识的 id 与「认识但没有文档」是两种错误：前者按上游口径说未知。
    await expect(roster.readDocument("nope")).rejects.toThrow(/未知的 agent preset：nope/u);
  });

  test("`register`：本部署做不到的都说清原因，不静默", async () => {
    const roster = new AgentPresetsStub();
    await expect(roster.register({ id: "x", plugins: [] })).rejects.toThrow(/没有上游注册表/u);
  });

  test("`compositionInventory` 说清「读不出组成行」，`inspectCompositions` 是空清单", async () => {
    const roster = new AgentPresetsStub();
    const inventory = await roster.compositionInventory();
    expect(inventory.map((entry) => [entry.id, entry.isDefault, entry.rows.length])).toEqual([
      [DEPLOYMENT_PRESET_ID, true, 0],
    ]);
    expect(inventory[0]?.broken, "读不出行要说原因，不能只说空").toContain("固定的行清单");
    expect(roster.inspectCompositions()).toEqual([]);
  });
});
