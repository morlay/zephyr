// 独立页面容器（`main` 里的一整页）：把上游一级页面（PluginManagerPage 的 workspace 形态）的骨架收在一处——
// 占满 `main`、52px 页头行与窗口 chrome 同行（macOS 交通灯 / `shell.leading` 控件在侧栏收起 / 抽屉时让位）、
// 960px 居中内容列、状态态整屏居中。业务页面只给标题、说明、动作、正文（两栏工作区再给左列导航），
// 不自己写页面骨架——设置 / 通知 / 会话管理三页共用这一份，视觉才统一。
//
// 结构（列两层，页头与内容各一个组件）：
// - `PageLayoutHeader`（`data-role="page-heading"`）：列——第一行是「标题 + 动作」的 Row（与窗口 chrome 同行、
//   整行 `data-window-drag`），第二行是 `subtitle`（视图 tabs / 页内导航）；**底线（0.5px）挂在这一列的底边**
//   （给了 subtitle 时它就是 subtitle 与内容列的交界）。三样都没给就不画页头。
// - `PageLayoutContent`（`data-role="page-content"`）：内容列——说明 + 正文。
// - 状态态（`status` 给了）：整屏居中，不画页头与正文。
//
// 两种形态（页头同一份）：
// - 单列页（`nav` 没给）：页头固定在上方，下面一个滚动层承载内容列。
// - 两栏工作区（`nav` 给了）：页头下面左列导航（自己滚）+ 右列内容（滚动层承载内容列）。
//
// 两档可选（缺省是上游一级页面那套，现有页面不受影响）：
// - `width="full"`：内容列撑满可用宽（没有 960 上限）且内距收紧——宽表格 / 列表页用；
// - `scroll="none"`：滚动层不滚、内容列吃掉剩下的高度并变 flex 列——滚动交给正文里的一层（列表区的容器）。
//   两者可以叠（会话管理页：整页撑满 + 只滚列表）。

import type { HTMLAttributes, ReactNode, Ref } from "react";
import { joinClass } from "./join-class.ts";
import {
  actionsStyle,
  barRowStyle,
  contentFillStyle,
  contentFullStyle,
  contentStyle,
  descriptionStyle,
  headerStyle,
  navStyle,
  pageStyle,
  paneStyle,
  scrollNoneStyle,
  scrollStyle,
  statusStyle,
  subtitleFullStyle,
  subtitleStyle,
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
  /** 页头第二行（视图 tabs / 页内导航）：在页头里（不随内容滚），页头底线在它下方；可省。 */
  subtitle?: ReactNode;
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

/** 页头（`PageLayout` 的第一块）的 props。 */
interface PageLayoutHeaderProps {
  title?: ReactNode;
  titleRef?: Ref<HTMLHeadingElement> | undefined;
  actions?: ReactNode;
  subtitle?: ReactNode;
  width: "column" | "full";
}

/**
 * 页头：第一行是「标题 + 动作」的 Row（窗口拖动区），第二行是附属行（`subtitle`）。
 * 三样都没给就不画；底色与底线在这一列上（底线是页头与内容列的交界）。
 * @param props - 标题、标题 ref、动作、附属行与宽档。
 * @returns 页头元素；三样都没给时 `null`。
 */
function PageLayoutHeader({
  title,
  titleRef,
  actions,
  subtitle,
  width,
}: PageLayoutHeaderProps): ReactNode {
  const hasBar = present(title) || present(actions);
  const hasSubtitle = present(subtitle);
  if (!hasBar && !hasSubtitle) return null;
  const subtitleClass = joinClass([
    subtitleStyle,
    width === "full" ? subtitleFullStyle : undefined,
  ]);
  return (
    <header className={headerStyle} data-role="page-heading">
      {hasBar ? (
        <div className={barRowStyle} data-window-drag>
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
      ) : null}
      {hasSubtitle ? (
        <div className={subtitleClass} data-role="page-subtitle">
          {subtitle}
        </div>
      ) : null}
    </header>
  );
}

/** 内容列（`PageLayout` 的第二块）的 props。 */
interface PageLayoutContentProps {
  description?: ReactNode;
  width: "column" | "full";
  scroll: "content" | "none";
  children?: ReactNode;
}

/**
 * 内容列：说明 + 正文（`width` / `scroll` 两档决定上限、内距与是否吃掉剩下的高度）。
 * @param props - 说明、宽档、滚动档与正文。
 * @returns 内容列元素。
 */
function PageLayoutContent({
  description,
  width,
  scroll,
  children,
}: PageLayoutContentProps): ReactNode {
  const contentClass = joinClass([
    contentStyle,
    width === "full" ? contentFullStyle : undefined,
    scroll === "none" ? contentFillStyle : undefined,
  ]);
  return (
    <div className={contentClass} data-role="page-content">
      {present(description) ? (
        <p className={descriptionStyle} data-role="page-description">
          {description}
        </p>
      ) : null}
      {children}
    </div>
  );
}

/**
 * 独立页面容器：按上游一级页面布局摆页面根、页头、内容列与状态态。
 * @param props - 标题、说明、动作、附属行、左列导航、状态态与正文（其余属性摊到根元素）。
 * @returns 页面容器元素。
 */
export function PageLayout({
  "data-role": dataRole,
  title,
  titleRef,
  description,
  subtitle,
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
  const rootClass = joinClass([pageStyle, className]);
  // 滚动层：`scroll="none"` 时只留布局（不给滚动）。
  const scrollClass = joinClass([scrollStyle, scroll === "none" ? scrollNoneStyle : undefined]);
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
  const header = (
    <PageLayoutHeader
      title={title}
      titleRef={titleRef}
      actions={actions}
      subtitle={subtitle}
      width={width}
    />
  );
  const content = (
    <PageLayoutContent description={description} width={width} scroll={scroll}>
      {children}
    </PageLayoutContent>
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
        {header}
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
      {header}
      <div className={scrollClass} data-role="page-scroll" data-scroll="page">
        {content}
      </div>
    </section>
  );
}
