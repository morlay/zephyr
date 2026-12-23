// 判据：右栏的按会话容器与上游 `RightbarRoot` 同构——外层 `.session`（上游同名的 `display: contents`，
// `[hidden]` 隐藏，带 `data-sidebar-right-session`）；`SessionProvider` 下渲 `rightbar.session`（owner 带
// width / viewportWidth / canShow / active / retainTab）；`mountView` 按该会话的 reference 调一次（右栏每会话的
// 保留）；非当前会话的子树 `hidden`。右栏里没有 aside 段：子代理列表归 `conversation.chat.aside`。
import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { propertyOf } from "@morlay/zephyr-app/contract";
import { vi } from "vitest";
import type { ReactNode } from "react";
import css from "../shell/rightbar-container.module.css";
import { RightbarContainer, type ViewLike } from "../shell/rightbar-container.tsx";

/** 渲染时的可选项。 */
interface Options {
  readonly selected?: boolean;
  readonly canShow?: boolean;
  readonly width?: number;
}

/** 一次渲染的句柄。 */
interface Rendered {
  readonly container: HTMLElement;
  readonly slots: readonly string[];
  readonly owners: ReadonlyMap<string, object>;
  readonly mounted: readonly unknown[];
  readonly unmount: () => void;
}

/**
 * 渲染一次右栏容器（平铺 props 手写：渲染器给的 seats 与注入面各给替身）。
 * @param options - 选没选中、面板可不可以看到、面板宽。
 * @returns 渲染句柄。
 */
function renderContainer(options: Options = {}): Rendered {
  const selected = options.selected ?? true;
  const canShow = options.canShow ?? true;
  const width = options.width ?? 420;
  const reference = { sessionId: "s-1", release: () => {} };
  const view: ViewLike = {
    sessionId: "s-1",
    reference,
    selected,
    retainTab: () => () => {},
  };
  const slots: string[] = [];
  const owners = new Map<string, object>();
  const mounted: unknown[] = [];
  const props = {
    useViews: <S,>(selector: (views: readonly ViewLike[]) => S): S => selector([view]),
    usePanelInfo: <S,>(selector: (info: { readonly activePanelId: string | null }) => S): S =>
      selector({ activePanelId: null }),
    SessionProvider: ({
      children,
    }: {
      readonly session: unknown;
      readonly children: ReactNode;
    }): ReactNode => <div data-probe-provider="">{children}</div>,
    renderSlot: (...args: readonly unknown[]): ReactNode => {
      const key = String(args[0]);
      const owner: object = typeof args[1] === "object" && args[1] !== null ? args[1] : {};
      slots.push(key);
      owners.set(key, owner);
      return <span data-slot-probe={key} />;
    },
    mountView: vi.fn((value: unknown) => {
      mounted.push(value);
      return () => {};
    }),
    reportAutoFullscreen: vi.fn((_autoFullscreen: boolean) => {}),
    width,
    viewportWidth: 1200,
    canShow,
  };
  const view$ = render(<RightbarContainer {...props} />);
  return {
    container: view$.container,
    slots,
    owners,
    mounted,
    unmount: () => {
      view$.unmount();
    },
  };
}

describe("右栏的按会话容器（只渲 rightbar.session 那一段）", () => {
  test("外层 `.session` 带 `data-sidebar-right-session`；SessionProvider 里渲 `rightbar.session`（没有 aside 段）", () => {
    const { container, slots, owners, unmount } = renderContainer();
    const session = container.querySelector('[data-sidebar-right-session="s-1"]');
    expect(session, "按会话的子树带 `data-sidebar-right-session`").not.toBeNull();
    expect(session?.className, "外层用上游同名的 `.session`（display: contents）").toContain(
      css.session ?? "\u0000",
    );
    expect(session?.hasAttribute("hidden"), "当前会话不该隐藏").toBe(false);
    expect(
      container.querySelectorAll("[data-probe-provider]"),
      "那一段在 SessionProvider 里",
    ).toHaveLength(1);
    expect(slots, "只渲 `rightbar.session`（子代理列表不在这里）").toEqual(["rightbar.session"]);
    expect(
      container.querySelector('[data-role="rightbar-aside-area"]'),
      "不再有自造的 aside 区",
    ).toBeNull();
    const owner = owners.get("rightbar.session");
    expect(propertyOf(owner, "width"), "`rightbar.session` 的 owner 带面板宽").toBe(420);
    expect(propertyOf(owner, "viewportWidth"), "带视口宽").toBe(1200);
    expect(propertyOf(owner, "active"), "带 active").toBe(selectedOf(true));
    expect(typeof propertyOf(owner, "retainTab"), "带 retainTab").toBe("function");
    unmount();
  });

  test("`mountView` 按该会话的 reference 调一次（右栏每会话的保留不断）", () => {
    const { mounted, unmount } = renderContainer();
    expect(mounted, "mountView 收到渲染器给的那份 reference").toEqual([
      { sessionId: "s-1", release: expect.any(Function) },
    ]);
    unmount();
  });

  test("非当前会话整块隐藏；面板不可见（`canShow` 假）时装进 owner（由上游右栏壳收起）", () => {
    const hidden = renderContainer({ selected: false });
    expect(
      hidden.container.querySelector('[data-sidebar-right-session="s-1"]')?.hasAttribute("hidden"),
      "非当前会话隐藏",
    ).toBe(true);
    hidden.unmount();

    const collapsed = renderContainer({ canShow: false });
    expect(
      propertyOf(collapsed.owners.get("rightbar.session"), "canShow"),
      "右栏收起时 owner 的 canShow 为假",
    ).toBe(false);
    collapsed.unmount();
  });
});

/**
 * 当前会话的 `active` 期望值（`visible && selected`；面板可见时就是选中状态）。
 * @param selected - 选没选中。
 * @returns 期望的 active。
 */
function selectedOf(selected: boolean): boolean {
  return selected;
}
