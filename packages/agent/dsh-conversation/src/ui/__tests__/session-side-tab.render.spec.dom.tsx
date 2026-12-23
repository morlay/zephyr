// 判据：右栏 `session://<id>` tab 的 body 照上游 `SidebarChatTab`——不走 `useResource`（`ResourceRegistry` 只认
// `dsh-resource://`，会永远 loading），按 `tab.contentId` 解析会话 id、经注入面 `retain` 保留（`sessions.retain` +
// 折叠继承历史）；外层是上游 `SidebarChat.module.css` 的 `.root`（`display: flex; width/height: 100%;`
// `min-width/min-height: 0`——输入框因此底部常驻而不是被内容撑出视口），`SessionProvider` 里渲
// `sidebar.session.chat` 那一格；释放时 `release` 展回并撤销保留。地址不合法给一条错误态，不调 `retain`。
//
// `SessionChatPanel`（照上游 `ConversationSlotPanel`）：按该会话的相位算 `phase` / `hero`（settling / hero /
// active），调 `conversation.content` 工厂（`embedded` 形态）并把 `views` 固定成 `FixedChatConversationView`
// （`conversation.session` 带 `{ view: 'chat' }`）。
import { bootstrapApplication, Injectable, inject, type OnInit } from "@morlay/zephyr";
import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { propertyOf } from "@morlay/zephyr-app/contract";
import { onTestFinished, vi } from "vitest";
import type { ReactNode } from "react";
import { ConfigFormsInMemory } from "@morlay/zephyr-app/ui";
import { SessionsClient } from "@morlay/dsh-session/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { UiConversation } from "../conversation/conversation.token.ts";
import { SlotsClient as Slots } from "@morlay/zephyr-ui/contract";
import {
  LayoutDefault,
  provideUi,
  registerAtRuntime,
  type SlotsRuntimeFace,
} from "@morlay/zephyr-ui/ui";
import { without } from "@morlay/zephyr";
import chatCss from "@deepseek-ai/dsh-client-ui-subagent/src/client/sidebar-chat/SidebarChat.module.css";
import {
  FixedChatConversationView,
  SessionChatPanel,
  SessionSideTabBodySeat,
  SessionTabBody,
  sessionAddressOf,
  type SessionRetention,
} from "../conversation/session-side-tab.tsx";

/** 装配夹具用的空组件（只为声明位置）。 */
function Blank(): null {
  return null;
}

/** 上游 `locale` / `theme` 行的 `inject` 里点了 `remote` 的名：给一个空壳占住这个名字。 */
@Injectable({ name: "remote" })
class RemoteStub {}

/**
 * 组件级 props：tab 信息、保留回调、`SessionProvider` 与工厂渲染面的替身。
 * @param options - `tab.contentId`。
 * @returns props 与调用记录。
 */
function bodyProps(options: { readonly contentId: string }) {
  const retained: SessionId[] = [];
  const released: SessionId[] = [];
  const slots: { readonly key: string; readonly owner: object }[] = [];
  return {
    retained,
    released,
    slots,
    props: {
      useTabInfo: (): { readonly tab: { readonly contentId: string } } => ({
        tab: { contentId: options.contentId },
      }),
      retain: (sessionId: SessionId): SessionRetention => {
        retained.push(sessionId);
        return {
          reference: { sessionId },
          release: () => {
            released.push(sessionId);
          },
        };
      },
      SessionProvider: ({
        children,
      }: {
        readonly session: unknown;
        readonly children?: ReactNode;
      }): ReactNode => <div data-probe-provider="">{children}</div>,
      renderSlot: (key: string, owner: object): ReactNode => {
        slots.push({ key, owner });
        return <div data-probe-slot={key} />;
      },
    },
  };
}

/**
 * 算相位用的会话 / 内容 / 目录快照（`SessionChatPanel` 的三个标准 seat）。
 * @param options - 会话快照、内容快照与目录里该行的 `blank`。
 * @returns `SessionChatPanel` 的 props 与收到的工厂调用。
 */
function panelProps(options: {
  readonly session?: Record<string, unknown>;
  readonly activeTargets?: readonly unknown[];
  readonly summaryBlank?: boolean;
}) {
  const calls: { readonly key: string; readonly owner: object; readonly slots?: unknown }[] = [];
  const session = {
    sessionId: "s-1",
    blank: false,
    awaitingFirstTurn: false,
    running: false,
    promptAttempted: false,
    openState: "open",
    ...options.session,
  };
  const conversation = { activeTargets: new Set(options.activeTargets ?? []) };
  const list = {
    byId: { "s-1": options.summaryBlank === undefined ? {} : { blank: options.summaryBlank } },
  };
  return {
    calls,
    props: {
      useSession: <S,>(selector: (value: typeof session) => S): S => selector(session),
      useConversation: <S,>(selector: (value: { activeTargets: ReadonlySet<unknown> }) => S): S =>
        selector(conversation),
      useSessions: <S,>(
        selector: (value: { byId: Record<string, { blank?: boolean } | undefined> }) => S,
      ): S => selector(list),
      renderFactorySlot: (
        key: string,
        owner: object,
        slots?: Readonly<Record<string, unknown>>,
      ): ReactNode => {
        calls.push({ key, owner, slots });
        return <div data-probe-factory={key} />;
      },
      openWorkspace: (): Promise<void> => Promise.resolve(),
    },
  };
}

describe("会话 tab 里的 chat 面板（照上游 ConversationSlotPanel）", () => {
  test("非空白会话：`embedded` 形态、相位 active，`views` 固定成 FixedChatConversationView", () => {
    const { props, calls } = panelProps({});
    const view = render(<SessionChatPanel {...props} />);
    expect(
      calls.map((call) => call.key),
      "调 `conversation.content` 工厂",
    ).toEqual(["conversation.content"]);
    expect(calls[0]?.owner, "embedded 形态、相位 active").toMatchObject({
      variant: "embedded",
      phase: "active",
      hero: false,
    });
    expect(
      typeof propertyOf(calls[0]?.owner, "onWorkspaceSelected"),
      "onWorkspaceSelected 是个回调",
    ).toBe("function");
    expect(calls[0]?.slots, "`views` 固定成 FixedChatConversationView").toEqual({
      slots: { views: FixedChatConversationView },
    });
    view.unmount();
  });

  test("`FixedChatConversationView` 渲 `conversation.session` 带 `{ view: 'chat' }`", () => {
    const rendered: { readonly key: string; readonly owner: object }[] = [];
    const view = render(
      <FixedChatConversationView
        renderSlot={(key: string, owner: object): ReactNode => {
          rendered.push({ key, owner });
          return <div data-probe-session="" />;
        }}
      />,
    );
    expect(rendered, "渲 `conversation.session` 那一格").toEqual([
      { key: "conversation.session", owner: { view: "chat" } },
    ]);
    expect(view.container.querySelector("[data-probe-session]"), "内容渲出来了").not.toBeNull();
    view.unmount();
  });

  test("空白会话两档：已打开（或摘要就空白）是 hero；目录还没戴上算 settling", () => {
    const blankSession = {
      blank: true,
      awaitingFirstTurn: true,
      promptAttempted: false,
      openState: "open",
    };
    const hero = panelProps({ session: blankSession });
    const heroView = render(<SessionChatPanel {...hero.props} />);
    expect(hero.calls[0]?.owner, "空白会话已打开：hero").toMatchObject({
      variant: "embedded",
      phase: "hero",
      hero: true,
    });
    heroView.unmount();

    const settling = panelProps({ session: { ...blankSession, openState: "loading" } });
    const settlingView = render(<SessionChatPanel {...settling.props} />);
    expect(settling.calls[0]?.owner, "目录那行还没戴上：settling").toMatchObject({
      variant: "embedded",
      phase: "settling",
      hero: false,
    });
    settlingView.unmount();

    const blankSummary = panelProps({
      session: { ...blankSession, openState: "loading" },
      summaryBlank: true,
    });
    const blankSummaryView = render(<SessionChatPanel {...blankSummary.props} />);
    expect(blankSummary.calls[0]?.owner, "摘要就说空白：hero").toMatchObject({
      phase: "hero",
      hero: true,
    });
    blankSummaryView.unmount();
  });
});

describe("右栏会话 tab 的 body（自己 retain，不走 useResource）", () => {
  test("合法地址：retain 被调一次；外层是上游 `.root`（给足高度），SessionProvider 里渲 `sidebar.session.chat`；卸载释放", () => {
    const { props, retained, released, slots } = bodyProps({ contentId: sessionAddressOf("s-1") });
    const view = render(<SessionTabBody {...props} />);
    expect(retained, "按 contentId 解析出的会话 id 保留一次").toEqual([SessionId("s-1")]);
    const body = view.container.querySelector('[data-role="session-tab-body"]');
    expect(body, "body 要渲出来（不是一直 loading）").not.toBeNull();
    expect(body?.className, "外层复用上游 SidebarChat.module.css 的 `.root`").toContain(
      chatCss.root ?? "\u0000",
    );
    expect(body?.hasAttribute("data-sidebar-chat"), "带上游的 `data-sidebar-chat` 标记").toBe(true);
    expect(
      body?.querySelector("[data-probe-provider]"),
      "内容在 SessionProvider 里",
    ).not.toBeNull();
    expect(
      slots.map((slot) => slot.key),
      "SessionProvider 里渲 `sidebar.session.chat`（相位与 content 工厂由它算）",
    ).toEqual(["sidebar.session.chat"]);
    view.unmount();
    expect(released, "卸载释放那次保留").toEqual([SessionId("s-1")]);
  });

  test("不认识的地址（异协议）：给错误态、不调 retain", () => {
    const { props, retained } = bodyProps({ contentId: "dsh-resource://sidechat/session/s-1" });
    const view = render(<SessionTabBody {...props} />);
    const status = view.container.querySelector('[data-role="session-tab-status"][role="alert"]');
    expect(status, "不合法地址给 alert 态").not.toBeNull();
    expect(retained, "不合法地址不该保留任何会话").toEqual([]);
    view.unmount();
  });
});

/** 测试用：声明 `sidebar.right.pane.tab`（keyed）位置（生产里由 `rightbar.session` 的 children 声明）。 */
@Injectable()
class DeclarePaneTabs implements OnInit {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  onInit(): void {
    registerAtRuntime(
      this.slots,
      {
        name: "root",
        children: { "sidebar.right.pane.tab": { kind: "keyed", scope: "session" } },
      },
      Blank,
    );
  }
}

describe("右栏会话 tab 的 body 座位（retain 注入面）", () => {
  test("`retain(id)` 走 `sessions.retain(id, { source: session, facets: { conversation: true } })` 并折叠继承历史；释放时展回并 release", async () => {
    const retainedWith: unknown[] = [];
    const folded: boolean[] = [];
    const releases = vi.fn();
    const app = await bootstrapApplication({
      providers: [
        ConfigFormsInMemory,
        RemoteStub,
        ...provideUi(without(LayoutDefault)),
        {
          provide: SessionsClient,
          useValue: {
            list: { getSnapshot: () => ({ byId: {} }) },
            retain: (id: SessionId, options: unknown) => {
              retainedWith.push({ id, options });
              return { binding: { ctx: {} }, release: releases };
            },
          },
        },
        {
          provide: UiConversation,
          useValue: {
            binding: () => ({
              setInheritedHistoryFolded: (value: boolean) => {
                folded.push(value);
              },
            }),
          },
        },
        DeclarePaneTabs,
        SessionSideTabBodySeat,
      ],
      timeoutMs: 30_000,
    });
    onTestFinished(async () => {
      await app.dispose();
    });
    const entry = app.get(Slots).entries("sidebar.right.pane.tab")[0];
    const factory = entry?.inject;
    if (factory === undefined) throw new Error("body 座位缺 inject 工厂");
    const face: unknown = Reflect.apply(factory, undefined, []);
    const retain = propertyOf(face, "retain");
    if (typeof retain !== "function") throw new Error("注入面缺 retain");
    const retention: unknown = Reflect.apply(retain, undefined, [SessionId("s-1")]);
    expect(retainedWith, "retain 的来源与 facet 照上游 sidechat 的保留语义").toEqual([
      {
        id: SessionId("s-1"),
        options: { source: "session", facets: { conversation: true } },
      },
    ]);
    expect(folded, "打开时折叠继承历史").toEqual([true]);
    const release = propertyOf(retention, "release");
    if (typeof release !== "function") throw new Error("保留缺 release");
    Reflect.apply(release, undefined, []);
    expect(folded, "释放时展回继承历史").toEqual([true, false]);
    expect(releases, "release 落到 sessions.retain 的引用上").toHaveBeenCalledTimes(1);
  });
});
