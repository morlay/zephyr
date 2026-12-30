// 渲染层 + 行为：折叠面板组的 `data-role`、展开集合、折叠体的显隐与禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Accordion, type AccordionItemData } from "../Accordion.tsx";

const ITEMS: readonly AccordionItemData[] = [
  { value: "a", title: "第一项", content: <span>第一项的正文</span> },
  { value: "b", title: "第二项", content: <span>第二项的正文</span> },
  { value: "c", title: "禁用的项", content: <span>不该看到</span>, disabled: true },
];

/** 受控的折叠面板组：展开集合由本组件持有。 */
function Demo() {
  const [value, setValue] = useState<readonly string[]>(["a"]);
  return <Accordion items={ITEMS} value={value} onChange={setValue} />;
}

describe("折叠面板组渲染层", () => {
  test("每个条目都有行头与折叠体；展开的那项 data-open、aria-expanded=true", () => {
    render(<Demo />);
    expect(document.querySelector("[data-role='accordion']")).toBeTruthy();
    expect(document.querySelectorAll("[data-role='accordion-item']").length).toBe(3);
    const trigger = screen.getByRole("button", { name: "第一项" });
    expect(trigger.getAttribute("data-role")).toBe("accordion-trigger");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.hasAttribute("data-open")).toBe(true);
    expect(screen.getByText("第一项的正文")).toBeTruthy();
    expect(screen.queryByText("第二项的正文")).toBeNull();
  });

  test("点另一项换展开（一次一项）：旧的那项 aria-expanded=false", () => {
    const seen: (readonly string[])[] = [];
    function Probe() {
      const [value, setValue] = useState<readonly string[]>(["a"]);
      return (
        <Accordion
          items={ITEMS}
          value={value}
          onChange={(next) => {
            seen.push(next);
            setValue(next);
          }}
        />
      );
    }
    render(<Probe />);
    fireEvent.click(screen.getByRole("button", { name: "第二项" }));
    expect(seen).toEqual([["b"]]);
    expect(screen.getByRole("button", { name: "第二项" }).getAttribute("aria-expanded")).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "第一项" }).getAttribute("aria-expanded")).toBe(
      "false",
    );
  });

  test("禁用的项：aria-disabled 且点不动", () => {
    let calls = 0;
    render(
      <Accordion
        items={ITEMS}
        value={["a"]}
        onChange={() => {
          calls += 1;
        }}
      />,
    );
    const trigger = screen.getByRole("button", { name: "禁用的项" });
    expect(trigger.getAttribute("aria-disabled")).toBe("true");
    expect(trigger.hasAttribute("data-disabled")).toBe(true);
    fireEvent.click(trigger);
    expect(calls).toBe(0);
  });
});
