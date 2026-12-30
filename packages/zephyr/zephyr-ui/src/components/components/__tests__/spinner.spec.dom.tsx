// 渲染层：加载指示吃上游 `StateDot.module.css` 的 ongoing 档（五个类名与 `data-side` 都挂上，结构对齐上游
// `StateDot.tsx` 的 `OngoingLoader`）—— 上游表那几条 `corner-shape: round` / 动画才因此命中。

import { render, screen } from "@testing-library/react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/StateDot.module.css";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Spinner } from "../Spinner.tsx";

describe("加载指示渲染层", () => {
  test("role=status + 无障碍名；上游 ongoing 档的五个类名与 data-side 都挂上", () => {
    render(<Spinner label="正在读取" />);
    const root = screen.getByRole("status", { name: "正在读取" });
    expect(root.getAttribute("data-state")).toBe("ongoing");
    expect(root.className).toContain(uiCss.spinner);
    expect(root.querySelector(`.${uiCss.spinnerTrack}`)).toBeTruthy();
    expect(root.querySelector(`.${uiCss.spinnerRotor}`)).toBeTruthy();
    const clips = [...root.querySelectorAll(`.${uiCss.spinnerClip}`)];
    expect(clips.map((clip) => clip.getAttribute("data-side"))).toEqual(["left", "right"]);
    expect(root.querySelectorAll(`.${uiCss.spinnerArc}`)).toHaveLength(2);
  });
});
