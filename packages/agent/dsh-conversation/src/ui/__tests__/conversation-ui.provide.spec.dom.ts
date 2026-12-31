// 收口（票 46 ⑤）：`provideConversationUi()` 的装配——两次 boot 都能起来并干净卸载；
// 清单里全是本仓行与座位（没有上游接管行）；不装路由行的对照装配（`upstreamSettingsShell`）行为不变。
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { onTestFinished, vi } from "vitest";
import { installMemoryStorage, provideClientChain } from "@morlay/zephyr-app/ui";
import { MockHost, MockHostTransport } from "@morlay/zephyr-app/testing";
import { provideCommandUi } from "@morlay/dsh-command/ui";
import { provideFileUploadUi } from "@morlay/dsh-upload/ui";
import { provideWorkspaceUi } from "@morlay/dsh-workspace/ui";
import { SidebarRightDefault } from "@morlay/zephyr-ui/ui";
import { provideConversationUi, upstreamSettingsShell } from "../index.ts";
import { CodeViewerSlots, provideSessionShellSlots } from "../shell/index.ts";
import { provideSessionSlots } from "../session-ui.provide.ts";
import { provideSidechatUi } from "../sidechat.provide.ts";
import { SidechatControl } from "../sidechat/sidechat.control.ts";
import {
  SidechatInsertSeat,
  SidechatNoticeSeat,
  SidechatSelectionSeat,
} from "../sidechat/sidechat.view.tsx";
import { SubagentActivities } from "../conversation/subagent-activities.ts";
import { SubagentReadOnlySeat } from "../conversation/subagent-readonly.seat.tsx";
import { SessionSideTab, SessionSideTabBodySeat } from "../conversation/session-side-tab.tsx";
import { SettingsContentSlots } from "../settings-content-slots.ts";
import { Slots } from "@morlay/zephyr-ui/contract";
import { SettingsEntrySeat } from "../settings-general-slots.tsx";
import {
  ConversationPageSeat,
  ConversationViewPageSeat,
} from "../conversation/conversation-page.seat.tsx";
import { ConversationSessionSeat } from "../conversation/conversation-session.seat.tsx";
import { ConversationSessionHeaderSeat } from "../conversation/conversation-session-header.seat.tsx";
import { ViewTabLocales } from "../conversation/view-tab-slots.ts";

/** 会话目录的首帧（`session/control` 流的最小基线：空投影）。 */
async function* baselineFrames() {
  yield { type: "baseline", value: { projections: { s1: { asOfSeq: -1, values: {} } } } };
}

/** 未读标记的首帧（`sessionStatus/follow` 的基线帧：`{ type: "baseline", items }`）。 */
async function* statusFrames() {
  yield { type: "baseline", items: [] };
}

/**
 * 装一次浏览器半（框架链 + 两个跨域前置 + 对话域整装入口）。
 * @param features - 传给 `provideConversationUi` 的 feature（不装路由行的对照用它）。
 * @returns 装好的应用。
 */
async function boot(
  ...features: Parameters<typeof provideConversationUi>
): Promise<Awaited<ReturnType<typeof bootstrapApplication>>> {
  onTestFinished(installMemoryStorage());
  return bootstrapApplication({
    providers: [
      // `configForms` 的真实现由对话域的 `SettingsHost` 给（装配面不装测试替身，否则同名撞车）。
      ...provideClientChain(configure(SidebarRightDefault, { onScreenScope: "session" })),
      // 替身宿主：会话目录空表 + 两条流的基线帧（缺实现会抛未处理的拒绝）。工作区那条 follow 流属
      // `dsh-workspace`（本 spec 不判它）：日志里会有一行「没有 workspace/follow 的流实现」，判据只看装配与卸载。
      {
        provide: MockHost,
        useValue: new MockHost(
          { "session/list": () => ({ ok: true, value: { items: [] } }) },
          {
            "session/control": () => baselineFrames(),
            // 未读标记那一半（`ui-session-status`）也订阅一条 follow 流。
            "sessionStatus/follow": () => statusFrames(),
          },
        ),
      },
      MockHostTransport,
      ...provideWorkspaceUi(),
      ...provideCommandUi(),
      ...provideConversationUi(...features),
      // 附件上传运行时（`fileUpload`）：行的 home 在 upload 域，`ConversationSlots` 要它。
      ...provideFileUploadUi(),
    ],
    timeoutMs: 60_000,
  });
}

describe("对话域浏览器半整装入口", { timeout: 120_000 }, () => {
  test("清单收口：会话界面 / 旁支会话 / 整装入口列的都是本仓行与座位", () => {
    const slots = provideSessionSlots();
    for (const row of [
      ConversationPageSeat,
      ConversationViewPageSeat,
      ConversationSessionSeat,
      ConversationSessionHeaderSeat,
      ViewTabLocales,
      SubagentActivities,
      SubagentReadOnlySeat,
    ]) {
      expect(slots, "会话界面清单缺了这条本仓座位").toContain(row);
    }
    const sidechat = provideSidechatUi();
    for (const row of [
      SidechatControl,
      SidechatNoticeSeat,
      SidechatInsertSeat,
      SidechatSelectionSeat,
    ]) {
      expect(sidechat, "旁支会话清单缺了这条本仓行 / 座位").toContain(row);
    }
    const ui = provideConversationUi();
    for (const row of [
      SidechatControl,
      SidechatNoticeSeat,
      SidechatInsertSeat,
      SidechatSelectionSeat,
      SubagentActivities,
      SubagentReadOnlySeat,
      SessionSideTab,
      SessionSideTabBodySeat,
      SettingsContentSlots,
      SettingsEntrySeat,
    ]) {
      expect(ui, "整装入口清单缺了这条本仓行 / 座位").toContain(row);
    }
  });

  test("两次 boot：第二次仍能起来（第一次卸载干净）", async () => {
    const first = await boot();
    await first.dispose();
    const second = await boot();
    await second.dispose();
    expect(true, "两次 boot 都成功").toBe(true);
  });

  test("不装路由行的对照装配（`upstreamSettingsShell`）也装得起来", async () => {
    const app = await boot(upstreamSettingsShell);
    await app.dispose();
    expect(true, "上游形态对照装配成功").toBe(true);
  });

  test("0.4：代码查看器行在壳清单里；编辑工作区对话框的目录流洞被占用", async () => {
    // 代码预览固定走 `ui-code-viewer` 的 `code.viewer`（上游 guide `new-file-preview-removal`）：
    // 自定义客户端名册不挂它，代码正文就退回纯文本。
    expect(provideSessionShellSlots(), "壳清单缺了代码查看器行").toContain(CodeViewerSlots);
    const app = await boot();
    try {
      // 目录选择器提供方要填 0.4 新增的第 4 个 directory-flow 洞（`workspace.dialogs.directoryFlow`）：
      // 空着时「编辑工作区」对话框不显示添加文件夹（上游 guide `workspace-client-environments`）。
      const slots = app.get(Slots);
      await vi.waitFor(
        () => {
          expect(
            slots.entriesOfSlot("workspace.dialogs.directoryFlow").length,
            "`workspace.dialogs.directoryFlow` 没有占用：编辑工作区对话框的添加文件夹不会出现",
          ).toBeGreaterThan(0);
        },
        { timeout: 5_000, interval: 20 },
      );
    } finally {
      await app.dispose();
    }
  });
});
