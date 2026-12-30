// 渲染层 + 行为：悬停卡的 `data-role`、触发按钮与悬停弹出。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { HoverCard } from "../HoverCard.tsx";

describe("悬停卡渲染层", () => {
  test("触发器是按钮：data-role 与无障碍名，没悬停时没有卡", () => {
    render(
      <HoverCard trigger="@ada" triggerLabel="Ada Lovelace 的资料">
        卡片正文
      </HoverCard>,
    );
    const trigger = screen.getByRole("button", { name: "Ada Lovelace 的资料" });
    expect(trigger.getAttribute("data-role")).toBe("hover-card");
    expect(trigger.tagName).toBe("BUTTON");
    expect(document.querySelector("[data-role='hover-card-content']")).toBeNull();
  });

  test("受控打开：卡片落地并带 data-role / data-slot", () => {
    render(
      <HoverCard trigger="@ada" open>
        卡片正文
      </HoverCard>,
    );
    const content = document.querySelector("[data-role='hover-card-content']");
    expect(content?.getAttribute("data-slot")).toBe("hover-card-content");
    expect(content?.textContent).toContain("卡片正文");
  });

  test("禁用时不弹", () => {
    render(
      <HoverCard trigger="@ada" delay={0} disabled>
        卡片正文
      </HoverCard>,
    );
    const trigger = screen.getByRole("button", { name: "@ada" });
    fireEvent.pointerEnter(trigger);
    fireEvent.focusIn(trigger);
    expect(document.querySelector("[data-role='hover-card-content']")).toBeNull();
  });
});
