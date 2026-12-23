// 判据：旁支会话三个座位组件的渲染与行为（本仓控件 + 注入面）。
// - 通知横幅：`notice` 有值就渲出 `Toast`（文案取字典），收起后消失；
// - 助手回复动作：只在旁支会话、父会话未归档且有定稿回复时渲染，点后调 `insertIntoMain(sessionId, text)`；
// - 选中文字动作：主会话才渲染（旁支 / 子代理不渲染），点后 `forkWithQuote(sessionId, text)` + `clearSelection()` +
//   `dismiss()`；没有选中文本时只收起浮动条。
/* oxlint-disable react/hooks -- 组件里的 `useSessions` / `useWorkspaces` / `useChat` / `useNotice` 是渲染器物化的框架 seats。 */
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { vi } from "vitest";
import { SessionId } from "@morlay/dsh-session/endpoint";
import type { SidechatNotice } from "../sidechat/sidechat.control.ts";
import {
  SidechatInsertAction,
  SidechatNoticeToast,
  SidechatSelectionAction,
} from "../sidechat/sidechat.view.tsx";

/** 父会话与子会话的 id。 */
const MAIN = SessionId("main");
const CHILD = SessionId("child-1");

/** 会话目录的最小结构（`useSessions` 的 selector 入参）。 */
interface ListLike {
  readonly byId: Readonly<
    Record<string, { readonly origin?: string; readonly parentId?: SessionId } | undefined>
  >;
}

/** Chat 快照的最小结构（`useChat` 的 selector 入参）。 */
interface ChatLike {
  readonly nodes: { values(): readonly unknown[] };
}

/**
 * 假的字典函数：返回键名本身（断言用键判「用对了文案」）。
 * @param key - 字典键。
 * @returns 键名。
 */
function tOf(key: string): string {
  return key;
}

/**
 * 一条助手回复的定稿快照（只有 `turn-tail` 那一个节点，closing 指向 `messageId`）。
 * @param messageId - 那条助手消息的 id。
 * @param text - 文本块的内容。
 * @returns Chat 快照。
 */
function chatWithReply(messageId: string, text: string): ChatLike {
  return {
    nodes: {
      values: () => [
        {
          kind: "turn-tail",
          data: {
            closing: {
              finalNode: { messageId, seq: 3 },
              blocks: [{ kind: "text", text }],
            },
          },
        },
      ],
    },
  };
}

describe("旁支会话的通知横幅", () => {
  test("`notice` 有值就渲出 Toast（文案取字典），收起后消失", () => {
    const dismiss = vi.fn();
    const props = (notice: SidechatNotice | null) => ({
      useNotice: <S,>(selector: (value: SidechatNotice | null) => S): S => selector(notice),
      dismiss,
      undoArchive: vi.fn(),
      rename: async (): Promise<void> => {},
      closeRename: (): void => {},
      stopAndArchive: async (): Promise<void> => {},
      closeArchiveConfirm: (): void => {},
      t: tOf,
    });
    const view = render(<SidechatNoticeToast {...props({ serial: 1, key: "createFailed" })} />);
    const toast = document.body.querySelector('[data-role="toast"]');
    expect(toast, "notice 有值时应当渲出 Toast").not.toBeNull();
    expect(toast?.textContent, "文案取字典的键").toContain("createFailed");
    view.rerender(<SidechatNoticeToast {...props(null)} />);
    expect(document.body.querySelector('[data-role="toast"]'), "收起后横幅消失").toBeNull();
    view.unmount();
  });
});

describe("助手回复的「引用到主对话」动作", () => {
  /**
   * 组件的平铺 props（会话目录、工作区、Chat 快照三个 hooks 与注入回调）。
   * @param options - 当前会话的来源、回复文本与插入回调。
   * @returns props。
   */
  function propsOf(options: {
    readonly origin: string | undefined;
    readonly replyText: string;
    readonly insertIntoMain: (sideSessionId: SessionId, text: string) => boolean;
  }) {
    const byId: Record<string, { origin?: string; parentId?: SessionId } | undefined> = {
      [MAIN]: {},
    };
    if (options.origin !== undefined) byId[CHILD] = { origin: options.origin, parentId: MAIN };
    const snapshot = chatWithReply("msg-1", options.replyText);
    return {
      sessionId: CHILD,
      messageId: "msg-1",
      useSessions: <S,>(selector: (list: ListLike) => S): S => selector({ byId }),
      useWorkspaces: <S,>(
        selector: (workspaces: { archivedSessionIds: readonly SessionId[] }) => S,
      ): S => selector({ archivedSessionIds: [] }),
      useChat: <S,>(selector: (chat: ChatLike) => S): S => selector(snapshot),
      insertIntoMain: options.insertIntoMain,
      t: tOf,
    };
  }

  test("非旁支会话（子代理等）不渲染", () => {
    const insert = vi.fn(() => true);
    const view = render(
      <SidechatInsertAction
        {...propsOf({ origin: "subagent", replyText: "答", insertIntoMain: insert })}
      />,
    );
    expect(view.container.innerHTML, "非旁支会话不该出现这个动作").toBe("");
    view.unmount();
  });

  test("旁支会话有定稿回复：渲出图标按钮，点后调 `insertIntoMain(sessionId, text)`", () => {
    const insert = vi.fn(() => true);
    const view = render(
      <SidechatInsertAction
        {...propsOf({ origin: "side", replyText: "这条回复", insertIntoMain: insert })}
      />,
    );
    const button = view.container.querySelector('button[data-role="icon-button"]');
    expect(button, "动作按钮应渲出来").not.toBeNull();
    expect(button?.getAttribute("aria-label"), "可访问名取字典的 insertToMain").toBe(
      "action.insertToMain",
    );
    if (button !== null) fireEvent.click(button);
    expect(insert, "点后应把定稿回复插回父会话草稿").toHaveBeenCalledWith(CHILD, "这条回复");
    view.unmount();
  });
});

describe("选中文字的侧边会话按钮", () => {
  /**
   * 组件的平铺 props。
   * @param options - 当前会话的来源、选区三个回调与 fork 回调。
   * @returns props。
   */
  function propsOf(options: {
    readonly origin: string;
    readonly text: string | null;
    readonly forkWithQuote: (sessionId: SessionId, quoteText: string) => void;
  }) {
    const clearSelection = vi.fn();
    const dismiss = vi.fn();
    return {
      sessionId: MAIN,
      readText: () => options.text,
      clearSelection,
      dismiss,
      useSessions: <S,>(selector: (list: ListLike) => S): S =>
        selector({ byId: { [MAIN]: { origin: options.origin } } }),
      forkWithQuote: options.forkWithQuote,
      t: tOf,
      clearSelectionSpy: clearSelection,
      dismissSpy: dismiss,
    };
  }

  test("旁支 / 子代理会话不渲染", () => {
    for (const origin of ["side", "subagent"]) {
      const view = render(
        <SidechatSelectionAction {...propsOf({ origin, text: "选中", forkWithQuote: vi.fn() })} />,
      );
      expect(view.container.innerHTML, `${origin} 会话不该出现这个按钮`).toBe("");
      view.unmount();
    }
  });

  test("主会话：点后 `forkWithQuote(sessionId, text)` + 清选区 + 收起浮动条", () => {
    const forkWithQuote = vi.fn();
    const { clearSelectionSpy, dismissSpy, ...props } = propsOf({
      origin: "main",
      text: "选中的话",
      forkWithQuote,
    });
    const view = render(<SidechatSelectionAction {...props} />);
    const button = view.container.querySelector("button");
    expect(button?.getAttribute("aria-label"), "aria-label 取字典的 title").toBe("title");
    if (button !== null) fireEvent.click(button);
    expect(forkWithQuote, "点后应带引用 fork 旁支会话").toHaveBeenCalledWith(MAIN, "选中的话");
    expect(clearSelectionSpy, "fork 后清掉选区").toHaveBeenCalledTimes(1);
    expect(dismissSpy, "fork 后收起浮动条").toHaveBeenCalledTimes(1);
    view.unmount();
  });

  test("没有选中文本时只收起浮动条（不 fork）", () => {
    const forkWithQuote = vi.fn();
    const { clearSelectionSpy, dismissSpy, ...props } = propsOf({
      origin: "main",
      text: null,
      forkWithQuote,
    });
    const view = render(<SidechatSelectionAction {...props} />);
    const button = view.container.querySelector("button");
    if (button !== null) fireEvent.click(button);
    expect(forkWithQuote, "没有文本不该 fork").not.toHaveBeenCalled();
    expect(dismissSpy, "只收起浮动条").toHaveBeenCalledTimes(1);
    expect(clearSelectionSpy).not.toHaveBeenCalled();
    view.unmount();
  });
});
