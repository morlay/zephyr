// 渲染层：列表分组 / 空态 / 计数徽标 / 字段组 / 状态点 / 翻页器 / 选项组（`data-role`、结构与交互）。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { ChoiceGroup } from "../ChoiceGroup.tsx";
import { EmptyState } from "../EmptyState.tsx";
import { Fieldset } from "../Fieldset.tsx";
import { ListGroup } from "../ListGroup.tsx";
import { StateDot } from "../StateDot.tsx";
import { stateDotStyle } from "../StateDot.css.ts";

/** 按选择器取一个元素（取不到就抛出：用例里的定位失败要大声）。 */
function elementOf(selector: string, root: ParentNode = document): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`没有元素 ${selector}`);
  return element;
}

/** 取第几个元素（取不到就抛出）。 */
function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`没有第 ${String(index)} 项`);
  return item;
}

const noop = (): void => {};

describe("列表分组", () => {
  test("给了标题就有分组头（标题 + 计数），组内的行在自己的那一块里", () => {
    render(
      <ListGroup title="工作区甲" meta="2">
        <span data-testid="row-child" />
      </ListGroup>,
    );
    const group = elementOf("[data-role='list-group']");
    expect(group.querySelector("[data-role='list-group-head']")?.textContent).toBe("工作区甲2");
    expect(
      group.querySelector("[data-role='list-group-body'] [data-testid='row-child']"),
    ).toBeTruthy();
  });

  test("没给标题就没有分组头（降级成一整块列表）", () => {
    render(<ListGroup>内容</ListGroup>);
    const group = elementOf("[data-role='list-group']");
    expect(group.querySelector("[data-role='list-group-head']")).toBeNull();
    expect(group.querySelector("[data-role='list-group-body']")?.textContent).toBe("内容");
  });
});

describe("空态", () => {
  test("主文案 + 可省的说明与动作", () => {
    const { rerender } = render(<EmptyState title="没有通知" />);
    const empty = elementOf("[data-role='empty-state']");
    expect(empty.textContent).toBe("没有通知");
    rerender(
      <EmptyState
        title="没有通知"
        description="有新问题时它会出现在这里"
        action={<button type="button">刷新</button>}
      />,
    );
    expect(empty.textContent).toContain("有新问题时它会出现在这里");
    expect(screen.getByRole("button", { name: "刷新" })).toBeDefined();
  });
});

describe("状态点", () => {
  test("缺省是 warning（要人注意的那一档，与侧栏「待回答」同一个），可换语义档与边长", () => {
    render(
      <>
        <StateDot />
        <StateDot state="done" size={14} />
      </>,
    );
    const dots = [...document.querySelectorAll<HTMLElement>("[data-role='state-dot']")];
    const warning = at(dots, 0);
    expect(warning.getAttribute("data-state")).toBe("warning");
    expect(warning.className).toContain(stateDotStyle);
    expect(warning.getAttribute("aria-hidden")).toBe("true");
    expect(warning.style.width).toBe("10px");
    const done = at(dots, 1);
    expect(done.getAttribute("data-state")).toBe("done");
    expect(done.style.width).toBe("14px");
  });
});

describe("字段组", () => {
  test("fieldset + legend 的语义，业务自己的标记走透传属性（不挤掉 data-role）", () => {
    render(
      <Fieldset legend="要发布吗？" data-question="q1">
        <span data-testid="control" />
      </Fieldset>,
    );
    const group = elementOf("[data-role='fieldset']");
    expect(group.tagName).toBe("FIELDSET");
    expect(group.getAttribute("data-question")).toBe("q1");
    expect(group.querySelector("legend")?.textContent).toBe("要发布吗？");
    expect(screen.getByTestId("control")).toBeTruthy();
  });
});

const OPTIONS = [
  { value: "先别发", label: "先别发" },
  { value: "发布", label: "发布 (推荐)", description: "推到主干" },
] as const;

describe("选项组", () => {
  test("单选：一组 radio 按钮，序号方块 + 推荐徽标 + 描述；点另一项只回那一项", () => {
    const seen: (readonly string[])[] = [];
    const { container } = render(
      <ChoiceGroup
        options={OPTIONS}
        value={["先别发"]}
        recommendedLabel="推荐"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const group = elementOf("[data-role='choice-group']", container);
    expect(group.getAttribute("data-multiple")).toBe("false");
    expect(group.getAttribute("role")).toBe("radiogroup");
    expect(group.querySelectorAll("[data-role='choice']")).toHaveLength(2);
    expect(screen.getByRole("radio", { name: "先别发" }).getAttribute("aria-checked")).toBe("true");
    const second = screen.getByRole("radio", { name: "发布" });
    expect(second.getAttribute("aria-checked")).toBe("false");
    expect(second.textContent).toContain("推荐");
    expect(second.textContent).toContain("推到主干");
    expect(second.querySelector("[data-role='choice-recommended']")?.textContent).toBe("推荐");
    expect(second.querySelector("[data-role='choice']")).toBeNull();
    fireEvent.click(second);
    expect(seen).toEqual([["发布"]]);
  });

  test("多选：checkbox 角色，勾一项加进去、再点去掉", () => {
    const seen: (readonly string[])[] = [];
    const { container } = render(
      <ChoiceGroup
        multiple
        options={OPTIONS}
        value={["先别发"]}
        recommendedLabel="推荐"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const group = elementOf("[data-role='choice-group']", container);
    expect(group.getAttribute("data-multiple")).toBe("true");
    expect(group.getAttribute("role")).toBe("group");
    const boxes = [...group.querySelectorAll<HTMLElement>("[data-role='choice']")];
    fireEvent.click(at(boxes, 1));
    fireEvent.click(at(boxes, 0));
    expect(seen).toEqual([["先别发", "发布"], []]);
  });

  test("自定义答案行：一行文本域（placeholder 与无障碍名都由调用方给），输入就回调", () => {
    const typed: string[] = [];
    render(
      <ChoiceGroup
        options={OPTIONS}
        value={[]}
        onChange={noop}
        custom={{
          value: "",
          placeholder: "输入你的答案",
          label: "自定义回答",
          onChange: (text) => {
            typed.push(text);
          },
        }}
      />,
    );
    const row = elementOf("[data-role='choice-custom']");
    const field = row.querySelector<HTMLTextAreaElement>("textarea");
    if (field === null) throw new Error("自定义答案行应该有文本域");
    expect(field.getAttribute("placeholder")).toBe("输入你的答案");
    expect(field.getAttribute("aria-label")).toBe("自定义回答");
    fireEvent.change(field, { target: { value: "先别动主干" } });
    expect(typed).toEqual(["先别动主干"]);
  });

  test("禁用：每一项都点不动", () => {
    let calls = 0;
    render(
      <ChoiceGroup
        options={OPTIONS}
        value={[]}
        disabled
        onChange={() => {
          calls += 1;
        }}
      />,
    );
    const first = screen.getByRole<HTMLButtonElement>("radio", { name: "先别发" });
    expect(first.disabled).toBe(true);
    fireEvent.click(first);
    expect(calls).toBe(0);
  });
});
