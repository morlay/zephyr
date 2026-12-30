// 渲染层 + 行为：标签的 `data-role`、`for` 指向控件、点它激活控件。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Label } from "../Label.tsx";

describe("标签渲染层", () => {
  test("画 label：data-role=label、for 指向控件", () => {
    render(
      <>
        <Label htmlFor="seed">种子</Label>
        <input id="seed" />
      </>,
    );
    const label = screen.getByText("种子");
    expect(label.tagName).toBe("LABEL");
    expect(label.getAttribute("data-role")).toBe("label");
    expect(label.getAttribute("for")).toBe("seed");
  });

  test("包裹控件：标签文字就是控件的无障碍名（原生包裹语义）", () => {
    render(
      <Label>
        备注
        <input id="note" />
      </Label>,
    );
    expect(screen.getByLabelText("备注").getAttribute("id")).toBe("note");
  });
});
