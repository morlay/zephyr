// 独立页面容器的渲染：统一页头（标题 / 动作，固定在上方、带窗口拖动标记）+ 滚动的内容列（说明 / 正文）；
// 两栏工作区多一列左导航；状态态整屏居中、不画页头；身份位与根元素上透传的属性。

import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { PageLayout } from "../PageLayout.tsx";

describe("独立页面容器", () => {
  test("单列页：标题与动作在固定页头里，说明与正文在滚动的内容列里", () => {
    const { container } = render(
      <PageLayout
        title="会话管理"
        description="管理归档会话"
        actions={<button type="button">导入</button>}
      >
        <div data-testid="body">正文</div>
      </PageLayout>,
    );
    const root = container.querySelector('[data-role="page"]');
    if (root === null) throw new Error("missing page root");
    expect(root.getAttribute("data-role")).toBe("page");
    expect(root.getAttribute("data-layout")).toBe("page");

    const heading = root.querySelector('[data-role="page-heading"]');
    if (heading === null) throw new Error("missing page heading");
    // 页头第一行是窗口拖动区（标题与动作都在它里面）；整条页头不是拖动区（附属行要能点）。
    const dragRow = heading.querySelector("[data-window-drag]");
    expect(dragRow?.querySelector('[data-role="page-title"]')?.textContent).toBe("会话管理");
    expect(dragRow?.querySelector('[data-role="page-actions"]')?.textContent).toBe("导入");
    expect(heading.hasAttribute("data-window-drag")).toBe(false);

    const scroll = root.querySelector('[data-role="page-scroll"]');
    expect(scroll?.getAttribute("data-scroll")).toBe("page");
    expect(scroll?.contains(heading ?? null)).toBe(false);
    expect(scroll?.querySelector('[data-role="page-description"]')?.textContent).toBe(
      "管理归档会话",
    );
    expect(
      scroll?.querySelector('[data-role="page-content"]')?.contains(screen.getByTestId("body")),
    ).toBe(true);
  });

  test("档位缺省：column + content（根上标默认档，滚动层与内容列只有基座类）", () => {
    const { container } = render(<PageLayout title="通知">正文</PageLayout>);
    const root = container.querySelector('[data-role="page"]');
    expect(root?.getAttribute("data-width")).toBe("column");
    expect(root?.getAttribute("data-scroll-mode")).toBe("content");
    expect(root?.querySelector('[data-role="page-scroll"]')?.className.split(" ")).toHaveLength(1);
    expect(root?.querySelector('[data-role="page-content"]')?.className.split(" ")).toHaveLength(1);
  });

  test('撑满 + 只滚正文（width="full" / scroll="none"）：根上带档位，滚动层与内容列各多一格类', () => {
    const plain = render(<PageLayout title="通知">正文</PageLayout>);
    const plainScroll = plain.container.querySelector('[data-role="page-scroll"]')?.className;
    const plainContent = plain.container.querySelector('[data-role="page-content"]')?.className;
    plain.unmount();

    const { container } = render(
      <PageLayout title="会话管理" width="full" scroll="none">
        <div data-testid="body">正文</div>
      </PageLayout>,
    );
    const root = container.querySelector('[data-role="page"]');
    expect(root?.getAttribute("data-width")).toBe("full");
    expect(root?.getAttribute("data-scroll-mode")).toBe("none");
    const scroll = root?.querySelector('[data-role="page-scroll"]');
    const content = root?.querySelector('[data-role="page-content"]');
    // 基座类还在，另加一格；与缺省档不是同一串（档位真的换了样式）。
    expect(scroll?.className.split(" ")).toHaveLength(2);
    expect(content?.className.split(" ")).toHaveLength(3);
    expect(scroll?.className).not.toBe(plainScroll);
    expect(content?.className).not.toBe(plainContent);
    expect(content?.contains(screen.getByTestId("body"))).toBe(true);
  });

  test("标题节点的 ref 挂到 h1 上（动作完成后焦点可收回标题）", () => {
    const ref = createRef<HTMLHeadingElement>();
    render(
      <PageLayout title="通知" titleRef={ref}>
        正文
      </PageLayout>,
    );
    expect(ref.current?.tagName).toBe("H1");
    expect(ref.current?.textContent).toBe("通知");
  });

  test("附属行（subtitle）：在页头里（标题行之后），不随内容滚", () => {
    const { container } = render(
      <PageLayout
        title="会话管理"
        actions={<button type="button">导入</button>}
        subtitle={<div data-testid="sub">视图 tabs</div>}
      >
        <div data-testid="body">正文</div>
      </PageLayout>,
    );
    const root = container.querySelector('[data-role="page"]');
    if (root === null) throw new Error("missing page root");
    const heading = root.querySelector('[data-role="page-heading"]');
    if (heading === null) throw new Error("missing page heading");
    // 附属行在页头里（页头的第二行）：第一行（标题 / 动作的拖动区）之后。
    const subtitle = heading.querySelector('[data-role="page-subtitle"]');
    if (subtitle === null) throw new Error("missing page subtitle");
    expect(subtitle.contains(screen.getByTestId("sub"))).toBe(true);
    const dragRow = heading.querySelector("[data-window-drag]");
    expect(dragRow?.nextElementSibling).toBe(subtitle);
    // 页头在内容列之前；附属行在页头里，因此不随内容滚。
    const order = [
      ...root.querySelectorAll('[data-role="page-heading"], [data-role="page-content"]'),
    ].map((node) => node.getAttribute("data-role"));
    expect(order).toEqual(["page-heading", "page-content"]);
    expect(root.querySelector('[data-role="page-scroll"]')?.contains(heading)).toBe(false);
  });

  test("没有 subtitle 就不画那一行", () => {
    const { container } = render(<PageLayout title="通知">正文</PageLayout>);
    expect(container.querySelector('[data-role="page-subtitle"]')).toBeNull();
  });

  test("标题 / 动作 / 附属行都没给时不画页头（只留内容列）", () => {
    const { container } = render(<PageLayout>正文</PageLayout>);
    const root = container.querySelector('[data-role="page"]');
    expect(root?.querySelector('[data-role="page-heading"]')).toBeNull();
    expect(root?.querySelector('[data-role="page-content"]')?.textContent).toBe("正文");
  });

  test("subtitle 也跟宽档走：full 档多一格类（内距与内容列对齐）", () => {
    const column = render(
      <PageLayout title="通知" subtitle={<span>视图</span>}>
        正文
      </PageLayout>,
    );
    const columnClass = column.container.querySelector('[data-role="page-subtitle"]')?.className;
    column.unmount();

    const { container } = render(
      <PageLayout title="会话管理" width="full" subtitle={<span>视图</span>}>
        正文
      </PageLayout>,
    );
    const subtitle = container.querySelector('[data-role="page-subtitle"]');
    expect(subtitle?.className.split(" ")).toHaveLength(2);
    expect(subtitle?.className).not.toBe(columnClass);
  });

  test("两栏工作区：页头 + 左列导航 + 右列内容分开，标题在页头里", () => {
    const { container } = render(
      <PageLayout
        title="设置"
        nav={<nav>导航</nav>}
        actions={<button type="button">动作</button>}
        subtitle={<div data-testid="sub">视图</div>}
      >
        <div data-testid="detail">详情</div>
      </PageLayout>,
    );
    const root = container.querySelector('[data-role="page"]');
    expect(root?.getAttribute("data-layout")).toBe("workspace");
    expect(root?.querySelector('[data-role="page-heading"]')?.textContent).toContain("设置");
    // 附属行也在页头里（不占右列内容区）。
    expect(
      root?.querySelector('[data-role="page-heading"]')?.contains(screen.getByTestId("sub")),
    ).toBe(true);
    expect(root?.querySelector('[data-role="page-nav"]')?.textContent).toBe("导航");
    const content = root?.querySelector('[data-role="page-content"]');
    expect(content?.contains(screen.getByTestId("detail"))).toBe(true);
    expect(
      root?.querySelector('[data-role="page-nav"]')?.contains(screen.getByTestId("detail")),
    ).toBe(false);
  });

  test("状态态：整屏居中、不画页头与标题（读取中 / 读失败没有正文可看）", () => {
    const { container } = render(<PageLayout aria-label="会话管理" status={<p>读取中</p>} />);
    const root = container.querySelector('[data-role="page"]');
    expect(root?.getAttribute("aria-label")).toBe("会话管理");
    expect(root?.querySelector('[data-role="page-status"]')?.textContent).toBe("读取中");
    expect(root?.querySelector('[data-role="page-heading"]')).toBeNull();
    expect(root?.querySelector("h1")).toBeNull();
  });

  test("状态态不画 subtitle（整屏居中时没有页头也没有附属行）", () => {
    const { container } = render(
      <PageLayout status={<p>读取中</p>} subtitle={<div data-testid="sub">视图 tabs</div>} />,
    );
    expect(container.querySelector('[data-role="page-subtitle"]')).toBeNull();
    expect(container.querySelector('[data-testid="sub"]')).toBeNull();
  });

  test("根元素的身份位可覆盖（页面保留自己的 data-role），其余属性摊到根元素", () => {
    const { container } = render(
      <PageLayout data-role="settings-page" data-section-role="settings" title="设置">
        正文
      </PageLayout>,
    );
    const root = container.querySelector('[data-role="settings-page"]');
    expect(root).not.toBeNull();
    expect(root?.getAttribute("data-section-role")).toBe("settings");
    expect(root?.getAttribute("data-layout")).toBe("page");
  });
});
