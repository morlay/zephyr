// 右栏的按会话容器：与上游 `RightbarRoot` 的 `.session` 同形（`display: contents`）——
// 只是排版占位，不产生盒子；非当前会话用 `hidden` 属性整块不画。
import { style } from "@vanilla-extract/css";

/** 按会话的容器：`display: contents`，`[hidden]` 时 `display: none`。 */
export const sessionStyle = style({
  display: "contents",
  selectors: {
    "&[hidden]": { display: "none" },
  },
});
