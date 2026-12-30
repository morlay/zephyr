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
        title="对话管理"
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
    expect(heading?.hasAttribute("data-window-drag")).toBe(true);
    expect(heading?.querySelector('[data-role="page-title"]')?.textContent).toBe("对话管理");
    expect(heading?.querySelector('[data-role="page-actions"]')?.textContent).toBe("导入");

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

  test("两栏工作区：页头 + 左列导航 + 右列内容分开，标题在页头里", () => {
    const { container } = render(
      <PageLayout title="设置" nav={<nav>导航</nav>} actions={<button type="button">动作</button>}>
        <div data-testid="detail">详情</div>
      </PageLayout>,
    );
    const root = container.querySelector('[data-role="page"]');
    expect(root?.getAttribute("data-layout")).toBe("workspace");
    expect(root?.querySelector('[data-role="page-heading"]')?.textContent).toContain("设置");
    expect(root?.querySelector('[data-role="page-nav"]')?.textContent).toBe("导航");
    const content = root?.querySelector('[data-role="page-content"]');
    expect(content?.contains(screen.getByTestId("detail"))).toBe(true);
    expect(
      root?.querySelector('[data-role="page-nav"]')?.contains(screen.getByTestId("detail")),
    ).toBe(false);
  });

  test("状态态：整屏居中、不画页头与标题（读取中 / 读失败没有正文可看）", () => {
    const { container } = render(<PageLayout aria-label="对话管理" status={<p>读取中</p>} />);
    const root = container.querySelector('[data-role="page"]');
    expect(root?.getAttribute("aria-label")).toBe("对话管理");
    expect(root?.querySelector('[data-role="page-status"]')?.textContent).toBe("读取中");
    expect(root?.querySelector('[data-role="page-heading"]')).toBeNull();
    expect(root?.querySelector("h1")).toBeNull();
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
