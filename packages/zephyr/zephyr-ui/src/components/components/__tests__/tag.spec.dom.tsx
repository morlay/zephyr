// 渲染层：标签的 `data-role` / 配色档与上游类名。

import { render, screen } from "@testing-library/react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/Tag.module.css";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Tag } from "../Tag.tsx";

describe("标签渲染层", () => {
  test("缺省 outline 档：data-role / data-tone 与上游类", () => {
    render(<Tag>已归档</Tag>);
    const tag = screen.getByText("已归档");
    expect(tag.getAttribute("data-role")).toBe("tag");
    expect(tag.getAttribute("data-tone")).toBe("outline");
    expect(tag.className).toContain(uiCss.tag);
  });

  test("配色档落到 data-tone；调用方的 className 合并在上游类旁边", () => {
    render(
      <Tag tone="quiet" className="extra">
        子代理
      </Tag>,
    );
    const tag = screen.getByText("子代理");
    expect(tag.getAttribute("data-tone")).toBe("quiet");
    expect(tag.className).toContain(uiCss.tag);
    expect(tag.className).toContain("extra");
  });
});
