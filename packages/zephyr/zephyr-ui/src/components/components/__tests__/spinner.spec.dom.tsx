// 渲染层：加载指示五个部件类与 `data-side` 都挂上（结构对齐上游 `StateDot.tsx` 的 `OngoingLoader`）——
// `Spinner.css.ts` 的 `corner-shape: round` / 动画规则才因此命中。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import {
  spinnerArcStyle,
  spinnerClipStyle,
  spinnerRotorStyle,
  spinnerStyle,
  spinnerTrackStyle,
} from "../Spinner.css.ts";
import { Spinner } from "../Spinner.tsx";

describe("加载指示渲染层", () => {
  test("role=status + 无障碍名；五个部件类与 data-side 都挂上", () => {
    render(<Spinner label="正在读取" />);
    const root = screen.getByRole("status", { name: "正在读取" });
    expect(root.getAttribute("data-state")).toBe("ongoing");
    expect(root.className).toContain(spinnerStyle);
    expect(root.querySelector(`.${spinnerTrackStyle}`)).toBeTruthy();
    expect(root.querySelector(`.${spinnerRotorStyle}`)).toBeTruthy();
    const clips = [...root.querySelectorAll(`.${spinnerClipStyle}`)];
    expect(clips.map((clip) => clip.getAttribute("data-side"))).toEqual(["left", "right"]);
    expect(root.querySelectorAll(`.${spinnerArcStyle}`)).toHaveLength(2);
  });
});
