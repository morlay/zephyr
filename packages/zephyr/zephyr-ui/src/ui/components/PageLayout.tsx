// 独立页面容器（`main` 里的一整页）：把上游一级页面（PluginManagerPage 的 workspace 形态）的骨架收在一处——
// 占满 `main`、52px 页头与窗口 chrome 同行（macOS 交通灯 / `shell.leading` 控件在侧栏收起 / 抽屉时让位）、
// 960px 居中内容列、状态态整屏居中。业务页面只给标题、说明、动作、正文（两栏工作区再给左列导航），
// 不自己写页面骨架——设置 / 通知 / 对话管理三页共用这一份，视觉才统一。
//
// 两种形态（页头同一份）：
// - 单列页（`nav` 没给）：页头固定在上方，下面一个滚动层承载内容列。
// - 两栏工作区（`nav` 给了）：页头下面左列导航（自己滚）+ 右列内容（滚动层承载内容列）。
// 状态态（`status` 给了）：整屏居中、不画页头与正文。
//
// 两档可选（缺省是上游一级页面那套，现有页面不受影响）：
// - `width="full"`：内容列撑满可用宽（没有 960 上限）且内距收紧——宽表格 / 列表页用；
// - `scroll="none"`：滚动层不滚、内容列吃掉剩下的高度并变 flex 列——滚动交给正文里的一层（列表区的容器）。
//   两者可以叠（对话管理页：整页撑满 + 只滚列表）。

import type { HTMLAttributes, ReactNode, Ref } from "react";
import {
  actionsStyle,
  barInnerStyle,
  barStyle,
  contentFillStyle,
  contentFullStyle,
  contentStyle,
  descriptionStyle,
  navStyle,
  pageStyle,
  paneStyle,
  scrollNoneStyle,
  scrollStyle,
  statusStyle,
  titleStyle,
  workspaceStyle,
} from "./PageLayout.css.ts";

/** 独立页面容器的 props。 */
export interface PageLayoutProps extends Omit<HTMLAttributes<HTMLElement>, "title" | "children"> {
  /** 根元素的 `data-role`（缺省 `page`；页面可以保留自己的身份位）。 */
  "data-role"?: string | undefined;
  /** 页头标题（`h1`）；状态态（`status`）时不画。 */
  title?: ReactNode;
  /** 标题节点的 ref（动作完成后把焦点收回标题用）。 */
  titleRef?: Ref<HTMLHeadingElement> | undefined;
  /** 说明文字（渲染在内容列顶部；可省）。 */
  description?: ReactNode;
  /** 页头右侧的动作区（可省）。 */
  actions?: ReactNode;
  /** 左列导航（两栏工作区的左列；给了就走工作区布局）。 */
  nav?: ReactNode;
  /** 整屏居中的状态态（加载 / 失败这类没有正文可看的；给了就不画页头与正文）。 */
  status?: ReactNode;
  /** 内容列宽度档；缺省 `column`（960px 居中列）；`full` 是撑满可用宽 + 内距收紧。 */
  width?: "column" | "full";
  /** 滚动档；缺省 `content`（滚动层整列滚）；`none` 是滚动层不滚、正文区自己撑满（滚动交给正文里那一层）。 */
  scroll?: "content" | "none";
  /** 正文。 */
  children?: ReactNode;
}

/** 是否画（`ReactNode` 里的空值：`null` / `undefined` 不画）。 */
function present(node: ReactNode): boolean {
  return node !== undefined && node !== null;
}

/**
 * 独立页面容器：按上游一级页面布局摆页面根、页头、内容列与状态态。
 * @param props - 标题、说明、动作、左列导航、状态态与正文（其余属性摊到根元素）。
 * @returns 页面容器元素。
 */
export function PageLayout({
  "data-role": dataRole,
  title,
  titleRef,
  description,
  actions,
  nav,
  status,
  width = "column",
  scroll = "content",
  className,
  children,
  ...rest
}: PageLayoutProps): ReactNode {
  const rootRole = dataRole ?? "page";
  // 空类名不上 DOM（调用方可能传 `""`）。
  const rootClass = [pageStyle, className]
    .filter((name): name is string => typeof name === "string" && name !== "")
    .join(" ");
  // 滚动层：`scroll="none"` 时只留布局（不给滚动）。
  const scrollClass = [scrollStyle, scroll === "none" ? scrollNoneStyle : undefined]
    .filter((name): name is string => typeof name === "string" && name !== "")
    .join(" ");
  // 内容列：`width="full"` 去上限与收紧内距，`scroll="none"` 加「吃掉剩下的高度」。
  const contentClass = [
    contentStyle,
    width === "full" ? contentFullStyle : undefined,
    scroll === "none" ? contentFillStyle : undefined,
  ]
    .filter((name): name is string => typeof name === "string" && name !== "")
    .join(" ");
  if (present(status)) {
    return (
      <section
        {...rest}
        data-role={rootRole}
        data-layout="page"
        data-width={width}
        data-scroll-mode={scroll}
        className={rootClass}
      >
        <div className={statusStyle} data-role="page-status">
          {status}
        </div>
      </section>
    );
  }
  const bar = (
    <header className={barStyle} data-role="page-heading" data-window-drag>
      <div className={barInnerStyle}>
        {present(title) ? (
          <h1 ref={titleRef} tabIndex={-1} className={titleStyle} data-role="page-title">
            {title}
          </h1>
        ) : null}
        {present(actions) ? (
          <div className={actionsStyle} data-role="page-actions">
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
  const content = (
    <div className={contentClass} data-role="page-content">
      {present(description) ? (
        <p className={descriptionStyle} data-role="page-description">
          {description}
        </p>
      ) : null}
      {children}
    </div>
  );
  if (present(nav)) {
    return (
      <section
        {...rest}
        data-role={rootRole}
        data-layout="workspace"
        data-width={width}
        data-scroll-mode={scroll}
        className={rootClass}
      >
        {bar}
        <div className={workspaceStyle}>
          <div className={navStyle} data-role="page-nav">
            {nav}
          </div>
          <div className={paneStyle}>
            <div className={scrollClass} data-role="page-scroll" data-scroll="page">
              {content}
            </div>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section
      {...rest}
      data-role={rootRole}
      data-layout="page"
      data-width={width}
      data-scroll-mode={scroll}
      className={rootClass}
    >
      {bar}
      <div className={scrollClass} data-role="page-scroll" data-scroll="page">
        {content}
      </div>
    </section>
  );
}
