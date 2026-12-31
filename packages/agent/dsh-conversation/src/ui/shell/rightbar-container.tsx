// 右栏的按会话容器（本仓自排布）：照上游 `RightbarRoot`，每个会话在 `<SessionProvider>` 下渲染 `rightbar.session`
//（上游 `RightbarSeat` 的 tab 栏与 pane 不动）。右栏里**只有 tab 那一段**：会话面板（含子智能体那一段）归上游
// `ui-session-panel` 的 `conversation.chat.aside`（见 `session-panel-slots.ts`），不再有自造的 `rightbar.aside` 位置。
//
// 布局：外层 `sessionStyle` 与上游同形（`display: contents`，`[hidden]` 时 `display: none`）。
//
// 两处接线**必须保留**（否则右栏每会话的保留断掉）：`useViews`（`hooks.views` 的物化）与 `mountView`
//（`SessionReference` 的保留，上游 `RightbarRoot.tsx:20` 的 `useLayoutEffect`）。
/* oxlint-disable react/hooks -- `useViews` / `usePanelInfo` 是渲染器物化的框架 seats（不是 React hooks）。 */
import { useLayoutEffect, type ReactNode } from "react";
import { propertyOf } from "@morlay/zephyr-app/contract";
import type { SessionReference } from "@deepseek-ai/dsh-api-session-controller/client";
import { isAutoFullscreen } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/shell/SidebarRight.tsx";
import { sessionStyle } from "./rightbar-container.css.ts";

/** 一个右栏会话视图（`SidebarSessionViews` 的快照元素里本容器读的几项；`reference` 由渲染器给，按判据收窄）。 */
export interface ViewLike {
  readonly sessionId: string;
  readonly reference: unknown;
  readonly selected: boolean;
  readonly retainTab: unknown;
}

/**
 * 判据：值像不像渲染器给的会话引用（`SessionReference`：有 `sessionId` 与 `release`）。
 * @param value - 视图清单里那条的 `reference`。
 * @returns 是不是会话引用。
 */
function isSessionReference(value: unknown): value is SessionReference {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof propertyOf(value, "sessionId") === "string" &&
    typeof propertyOf(value, "release") === "function"
  );
}

/** 容器组件拿到的平铺 props（owner 的几何三项 + 注入面 + 标准 seats）。 */
interface RightbarContainerProps {
  readonly useViews: <S>(selector: (views: readonly ViewLike[]) => S) => S;
  readonly usePanelInfo: <S>(selector: (info: { readonly activePanelId: string | null }) => S) => S;
  readonly SessionProvider: (props: {
    readonly session: SessionReference | undefined;
    readonly children: ReactNode;
  }) => ReactNode;
  // 渲染面按擦除面收：`PropsRenderSlots<'rightbar.session'>` 的键域是窄联合，运行时 `renderSlot` 收的就是键字符串。
  readonly renderSlot: (...args: never[]) => ReactNode;
  readonly mountView: (reference: SessionReference) => () => void;
  readonly reportAutoFullscreen: (autoFullscreen: boolean) => void;
  readonly width: number;
  readonly viewportWidth: number;
  readonly canShow: boolean;
}

/**
 * 一个会话的右栏子树（`rightbar.session` 那一段），非当前会话藏起来。
 * @param props - 容器 props + 该会话的视图 + 是不是当前面板可见。
 * @returns 该会话的右栏子树。
 */
function RightbarSessionView(
  props: RightbarContainerProps & { readonly view: ViewLike; readonly visible: boolean },
): ReactNode {
  const { view, visible, mountView, SessionProvider, width, viewportWidth, canShow } = props;
  // 渲染面按擦除面调：`renderSlot` 的键域是窄联合（这里只渲 `rightbar.session` 那一格）。
  const render = (key: string, owner: object): ReactNode =>
    Reflect.apply(props.renderSlot, undefined, [key, owner]);
  const reference = view.reference;
  useLayoutEffect(
    () => (isSessionReference(reference) ? mountView(reference) : () => {}),
    [mountView, reference],
  );
  const active = visible && view.selected;
  return (
    <div className={sessionStyle} hidden={!active} data-sidebar-right-session={view.sessionId}>
      <SessionProvider session={isSessionReference(reference) ? reference : undefined}>
        {render("rightbar.session", {
          width,
          viewportWidth,
          canShow,
          active,
          retainTab: view.retainTab,
        })}
      </SessionProvider>
    </div>
  );
}

/**
 * 右栏的按会话容器：渲每个会话的 `rightbar.session`，隐藏当前会话之外的子树（保留各自的 reference）。
 * @param props - 框架几何、视图清单与注入面（`useViews` / `mountView`）。
 * @returns 前台与会话保留的后台右栏。
 */
export function RightbarContainer(props: RightbarContainerProps): ReactNode {
  const visible = props.usePanelInfo((info) => info.activePanelId === null);
  const views = props.useViews((value) => value);
  const { reportAutoFullscreen } = props;
  // 上游 `RightbarRoot` 同此：自动全屏由根座位按视口宽度算（列在任何宽度都渲染，与会话无关）。
  const autoFullscreen = isAutoFullscreen(props.viewportWidth);
  useLayoutEffect(() => {
    reportAutoFullscreen(autoFullscreen);
  }, [reportAutoFullscreen, autoFullscreen]);
  return (
    <>
      {views.map((view) => (
        <RightbarSessionView key={view.sessionId} {...props} view={view} visible={visible} />
      ))}
    </>
  );
}
