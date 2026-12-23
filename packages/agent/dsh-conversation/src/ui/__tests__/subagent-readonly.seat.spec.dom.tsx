// 判据：子代理的只读 composer（`conversation.composer` chain）：`one-shot` / `unknown` 两类子代理会话被它认领
// （`select` 返回 `{ reason }`），可交互会话与普通会话返回 `null`（交给别的 composer 条目）；组件渲出 `role=status`
// 的两行文案。
import { bootstrapApplication, configure, inject, Injectable, type OnInit } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { onTestFinished } from "vitest";
import { render } from "@testing-library/react";
import {
  ConfigFormsInMemory,
  installMemoryStorage,
  provideClientChain,
} from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { SlotsClient as Slots } from "@morlay/zephyr-ui/contract";
import {
  registerAtRuntime,
  SidebarRightDefault,
  type SlotsRuntimeFace,
} from "@morlay/zephyr-ui/ui";
import {
  SubagentReadOnlyNotice,
  SubagentReadOnlySeat,
} from "../conversation/subagent-readonly.seat.tsx";
import { SubagentSlots } from "../conversation/subagent-slots.ts";

/** 装配夹具用的空组件（只为声明位置）。 */
function Blank(): null {
  return null;
}

/** 测试用：声明 `conversation.composer`（生产里由上游 `ui-conversation` 的行声明）。 */
@Injectable()
class DeclareComposer implements OnInit {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  onInit(): void {
    registerAtRuntime(
      this.slots,
      {
        name: "root",
        // 影子掉 layout 的那一格（本 spec 不渲 root）。
        priority: -1,
        children: {
          "conversation.composer": { kind: "chain", scope: "session" },
        },
      },
      Blank,
    );
  }
}

/**
 * 装一次：UI 机制 + 子代理的字典行与只读座位（位置声明由夹具给）。
 * @returns 装配句柄。
 */
async function mount(): Promise<Awaited<ReturnType<typeof bootstrapApplication>>> {
  onTestFinished(installMemoryStorage());
  return bootstrapApplication({
    providers: [
      ConfigFormsInMemory,
      ...provideClientChain(configure(SidebarRightDefault, { onScreenScope: "session" })),
      {
        provide: SessionController,
        useValue: {
          list: { getSnapshot: () => ({ byId: {}, projectionsBySession: {} }) },
          binding: () => undefined,
          retain: () => ({ ready: Promise.resolve(), binding: { ctx: {} }, release: () => {} }),
          fork: async () => ({}),
        },
      },
      DeclareComposer,
      SubagentSlots,
      SubagentReadOnlySeat,
    ],
    timeoutMs: 60_000,
  });
}

describe("只读 composer 组件", () => {
  test("`one-shot` 与 `unknown` 两态各自渲出 `role=status` 的两行文案", () => {
    const oneShot = render(
      <SubagentReadOnlyNotice matched={{ reason: "one-shot" }} t={(key) => key} />,
    );
    const status = oneShot.container.querySelector('[role="status"]');
    expect(status, "只读提示是 `role=status`").not.toBeNull();
    expect(status?.textContent, "一次性子代理的文案").toContain("readonly.oneShot.title");
    expect(status?.textContent).toContain("readonly.oneShot.body");
    oneShot.unmount();

    const unknown = render(
      <SubagentReadOnlyNotice matched={{ reason: "unknown" }} t={(key) => key} />,
    );
    const unknownStatus = unknown.container.querySelector('[role="status"]');
    expect(unknownStatus?.textContent, "未读子会话的文案").toContain("readonly.title");
    expect(unknownStatus?.textContent).toContain("readonly.unknown.body");
    unknown.unmount();
  });
});

describe("只读 composer 座位的装配面", () => {
  test("`conversation.composer` 的 `select`：`unknown` / `one-shot` 各自认领，可交互与普通会话返回 `null`", async () => {
    const app = await mount();
    try {
      const entries = app.get(Slots).entries("conversation.composer");
      expect(entries, "只读 composer 座位没注册进 chain 位置").toHaveLength(1);
      const select = entries[0]?.select;
      if (select === undefined) throw new Error("chain 条目缺 select");
      const selectOf = (owner: object): unknown => Reflect.apply(select, undefined, [owner]);
      expect(
        selectOf({ session: { subagent: { address: { mode: "unknown" } } } }),
        "未读子会话：只读",
      ).toEqual({ reason: "unknown" });
      expect(
        selectOf({ session: { subagent: { address: { mode: "one-shot" } } } }),
        "一次性子代理：只读",
      ).toEqual({ reason: "one-shot" });
      expect(
        selectOf({ session: { subagent: { address: { mode: "continuable" } } } }),
        "可交互子代理：不认领（交给普通 composer）",
      ).toBeNull();
      expect(selectOf({ session: { subagent: null } }), "普通会话：不认领").toBeNull();
      expect(selectOf({ session: null }), "没有会话：不认领").toBeNull();
    } finally {
      await app.dispose();
    }
  });
});
