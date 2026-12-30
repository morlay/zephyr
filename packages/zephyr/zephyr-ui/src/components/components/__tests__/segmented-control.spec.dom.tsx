// 渲染层 + 行为：分段控件的 `data-role`、无障碍名、选中态、点击与方向键。

import { fireEvent, render, screen } from "@testing-library/react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/SegmentedControl.module.css";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { SegmentedControl } from "../SegmentedControl.tsx";

const OPTIONS = [
  { value: "unset", label: "默认" },
  { value: "allow", label: "允许" },
  { value: "deny", label: "禁止", disabled: true },
] as const;

describe("分段控件渲染层", () => {
  test("画 role=radiogroup：名字走 label，选中段 aria-checked；带 data-role 与上游类", () => {
    const { container } = render(
      <SegmentedControl label="bash" value="unset" options={OPTIONS} onChange={() => {}} />,
    );
    const group = screen.getByRole("radiogroup", { name: "bash" });
    expect(group.getAttribute("data-role")).toBe("segmented-control");
    expect(group.className).toContain(uiCss.control);
    const selected = screen.getByRole("radio", { name: "默认" });
    expect(selected.getAttribute("aria-checked")).toBe("true");
    expect(selected.className).toContain(uiCss.tab);
    expect(screen.getByRole("radio", { name: "允许" }).getAttribute("aria-checked")).toBe("false");
    // 上游的指示器按段数与选中下标定位：这两个变量落在 root 上。
    expect(group.style.getPropertyValue("--dsh-segment-count")).toBe("3");
    expect(group.style.getPropertyValue("--dsh-segment-index")).toBe("0");
    expect(
      container.querySelector(`[data-slot='segmented-control-indicator']`)?.className,
    ).toContain(uiCss.indicator);
  });

  test("点击另一段请求那个值；点已选中的段不回调", () => {
    const seen: string[] = [];
    render(
      <SegmentedControl
        label="bash"
        value="unset"
        options={OPTIONS}
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "默认" }));
    fireEvent.click(screen.getByRole("radio", { name: "允许" }));
    expect(seen).toEqual(["allow"]);
  });

  test("禁用的段点不动（原生 disabled + aria-disabled）", () => {
    let calls = 0;
    render(
      <SegmentedControl
        label="bash"
        value="unset"
        options={OPTIONS}
        onChange={() => {
          calls += 1;
        }}
      />,
    );
    const denied = screen.getByRole<HTMLButtonElement>("radio", { name: "禁止" });
    expect(denied.disabled).toBe(true);
    expect(denied.getAttribute("aria-disabled")).toBe("true");
    expect(denied.hasAttribute("data-disabled")).toBe(true);
    fireEvent.click(denied);
    expect(calls).toBe(0);
  });

  test("选中段落 aria-checked + data-checked；组禁用时每段只落 aria-disabled + data-disabled（不落原生 disabled）", () => {
    const { rerender } = render(
      <SegmentedControl label="bash" value="unset" options={OPTIONS} onChange={() => {}} />,
    );
    const selected = screen.getByRole("radio", { name: "默认" });
    expect(selected.getAttribute("aria-checked")).toBe("true");
    expect(selected.hasAttribute("data-checked")).toBe(true);
    expect(selected.getAttribute("aria-disabled")).toBeNull();

    rerender(
      <SegmentedControl
        label="bash"
        value="unset"
        options={OPTIONS}
        disabled
        onChange={() => {}}
      />,
    );
    const held = screen.getByRole<HTMLButtonElement>("radio", { name: "默认" });
    // 组禁用不落原生 disabled —— extra 的 `.tab[data-slot][aria-disabled='true']` 就靠这两个属性命中。
    expect(held.disabled).toBe(false);
    expect(held.getAttribute("aria-disabled")).toBe("true");
    expect(held.hasAttribute("data-disabled")).toBe(true);
  });

  test("方向键在选项间走：从选中段往右一段请求下一个可用值", () => {
    const seen: string[] = [];
    render(
      <SegmentedControl
        label="bash"
        value="unset"
        options={[
          { value: "unset", label: "默认" },
          { value: "allow", label: "允许" },
        ]}
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const selected = screen.getByRole("radio", { name: "默认" });
    selected.focus();
    fireEvent.keyDown(selected, { key: "ArrowRight" });
    expect(seen).toEqual(["allow"]);
  });
});
