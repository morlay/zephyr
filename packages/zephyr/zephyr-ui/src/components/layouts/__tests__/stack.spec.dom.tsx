// 布局原语的渲染：`fill` / `scroll` 两档落在对的类上，结构是「一层占满包一层滚动」。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { fillStyle, padPageStyle, scrollStyle, stackStyle } from "../layout.css.ts";
import { Stack } from "../Stack.tsx";
import { Text } from "../Text.tsx";

describe("布局原语的占满与滚动", () => {
  test("Stack fill 是占满那一档（自己不滚），里面的 Stack scroll 才是滚动容器", () => {
    render(
      <Stack fill data-testid="root">
        <Stack scroll pad="page" gap={14} data-testid="scroller">
          <Text size="md">内容</Text>
        </Stack>
      </Stack>,
    );
    const root = screen.getByTestId("root");
    const scroller = screen.getByTestId("scroller");
    expect(root.className).toContain(fillStyle);
    expect(root.className).not.toContain(scrollStyle);
    expect(scroller.className).toContain(scrollStyle);
    expect(scroller.className).toContain(padPageStyle);
    expect(root.contains(scroller)).toBe(true);
    expect(root.className).toContain(stackStyle);
  });
});
