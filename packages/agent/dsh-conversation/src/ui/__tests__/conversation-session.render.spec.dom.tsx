// 判据：会话体（视图区）照上游 `DefaultConversationViews`——外面包上游 `ConversationRoot.module.css` 的
// `.viewArea`（`display: flex; flex: 1; flex-direction: column; min-height: 0`）；`viewId` 取
// `props.view ?? resolveActiveView(tabs, store.view)?.id`：显式给的 `view`（右栏会话 tab 的 `{ view: 'chat' }`）
// 优先，否则读「地址同步后的 `store.view`」（`ConversationShellStore` 订 `Router.subscribeApplied` 写它，
// 与头部的 `aria-selected` 同一份）；`conversation.view` 按 `only: viewId` 渲染；空白会话不渲视图区。
import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import type { ReactNode } from "react";
import css from "@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css";
import { SessionViewArea } from "../conversation/conversation-session.seat.tsx";

/** 一次渲染的句柄：`renderSlot` 收到的 `only` 与容器。 */
interface Rendered {
  readonly only: readonly (string | undefined)[];
  readonly keys: readonly string[];
  readonly container: HTMLElement;
  readonly unmount: () => void;
}

/**
 * 渲染视图区（平铺 props 手写：渲染器给的那些 seats 的替身）。
 * @param options - store 里的视图（地址同步后的那份）、调用方显式给的 `view`、是不是空白会话。
 * @returns 渲染句柄。
 */
function renderView(options: {
  readonly storeView?: string | null;
  readonly view?: string;
  readonly blank?: boolean;
}): Rendered {
  const only: (string | undefined)[] = [];
  const keys: string[] = [];
  const props = {
    ...(options.view === undefined ? {} : { view: options.view }),
    renderSlot: (key: string, _owner: object, opts?: { only?: string }): ReactNode => {
      keys.push(key);
      only.push(opts?.only);
      return <div data-probe-view={opts?.only} />;
    },
    useStore: <S,>(selector: (state: { view: string | null }) => S): S =>
      selector({ view: options.storeView ?? null }),
    actions: { openView: (): void => {}, completeViewRequest: (): void => {} },
    useConversationViews: <S,>(
      selector: (tabs: readonly { id: string; label: string }[]) => S,
    ): S =>
      selector([
        { id: "chat", label: "对话" },
        { id: "trajectory", label: "轨迹" },
      ]),
    useSession: <S,>(
      selector: (session: { blank?: boolean; awaitingFirstTurn?: boolean }) => S,
    ): S => selector({ blank: options.blank === true, awaitingFirstTurn: options.blank === true }),
    useConversation: <S,>(
      selector: (conversation: { activeTargets?: ReadonlySet<string> }) => S,
    ): S => selector({ activeTargets: new Set<string>() }),
  };
  const view = render(<SessionViewArea {...props} />);
  return {
    only,
    keys,
    container: view.container,
    unmount: () => {
      view.unmount();
    },
  };
}

describe("会话体的视图区（viewArea 容器 + viewId 读 props.view / 地址同步后的 store.view）", () => {
  test("外层包上游 `.viewArea`（display: flex / flex: 1 / flex-direction: column / min-height: 0）", () => {
    const { container, unmount } = renderView({ storeView: "trajectory" });
    const area = container.querySelector(`.${css.viewArea}`);
    expect(area, "视图区要包上游的 `.viewArea`（被输入区压住、撑满剩余高度）").not.toBeNull();
    expect(
      area?.querySelector('[data-probe-view="trajectory"]'),
      "视图那一格在 `.viewArea` 里",
    ).not.toBeNull();
    unmount();
  });

  test("`store.view` 是 trajectory（地址 `/conversations/{id}/trajectory` 同步后）：只渲 `only: trajectory` 那一格", () => {
    const { only, keys, container, unmount } = renderView({ storeView: "trajectory" });
    expect(keys, "渲的是 `conversation.view` 位置").toEqual(["conversation.view"]);
    expect(only, "按 store.view 选那一格").toEqual(["trajectory"]);
    expect(
      container.querySelector('[data-probe-view="trajectory"]'),
      "只渲染那一格",
    ).not.toBeNull();
    unmount();
  });

  test("显式给的 `view` 优先（右栏会话 tab 固定 chat）：`store.view` 是 trajectory 也渲 chat", () => {
    const forced = renderView({ storeView: "trajectory", view: "chat" });
    expect(forced.only, "照上游 `view ?? active?.id`：显式给的 `view` 优先").toEqual(["chat"]);
    forced.unmount();
  });

  test("`store.view` 为 null（切会话回默认视图）：回默认视图 chat；是 chat 就是 chat", () => {
    const byDefault = renderView({});
    expect(byDefault.only, "store.view 为 null：回默认视图 chat").toEqual(["chat"]);
    byDefault.unmount();

    const byChat = renderView({ storeView: "chat" });
    expect(byChat.only, "store.view 是 chat").toEqual(["chat"]);
    byChat.unmount();
  });

  test("空白会话：不渲视图区（新会话空态）", () => {
    const { keys, unmount } = renderView({ storeView: "trajectory", blank: true });
    expect(keys, "空白会话不渲任何视图").toEqual([]);
    unmount();
  });
});
