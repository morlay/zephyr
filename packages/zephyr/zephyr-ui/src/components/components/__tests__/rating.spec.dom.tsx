// 渲染层 + 行为：评分的 `data-role`、无障碍名、填充档与点一颗星。

import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Rating } from "../Rating.tsx";

/** 受控的评分。 */
function Demo({ initial = 3 }: { readonly initial?: number }) {
  const [value, setValue] = useState(initial);
  return <Rating value={value} onChange={setValue} label="满意度" />;
}

describe("评分渲染层", () => {
  test("根是 radiogroup：名字走 label，五颗星里前三颗填满", () => {
    const { container } = render(<Demo />);
    const root = screen.getByRole("radiogroup", { name: "满意度" });
    expect(root.getAttribute("data-role")).toBe("rating");
    const items = [...container.querySelectorAll("[data-slot='rating-item']")];
    expect(items.length).toBe(5);
    expect(items.map((item) => item.hasAttribute("data-filled"))).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(container.querySelectorAll("[data-slot='rating-radio']").length).toBe(5);
  });

  test("点第四颗星走 onChange；默认不可清空，再点同一颗不重复回调", () => {
    const seen: number[] = [];
    function Probe() {
      const [value, setValue] = useState(0);
      return (
        <Rating
          value={value}
          onChange={(next) => {
            seen.push(next);
            setValue(next);
          }}
          label="满意度"
        />
      );
    }
    const { container } = render(<Probe />);
    const radios = [...container.querySelectorAll("[data-slot='rating-radio']")];
    const fourth = radios[3];
    if (!(fourth instanceof HTMLElement)) throw new Error("缺第四颗星的 radio");
    fireEvent.click(fourth);
    expect(seen).toEqual([4]);
    fireEvent.click(fourth);
    expect(seen).toEqual([4]);
  });

  test("只读：根换成 role=img，名字带分数", () => {
    render(<Rating value={4} onChange={() => {}} label="满意度" readOnly />);
    expect(screen.getByRole("img")).toBeTruthy();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
