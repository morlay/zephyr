// 顶部横幅（Toast）：短暂提示与报错，从页面顶部滑入、停住、淡出后由 owner 卸载。
//
// 行为照上游 `ui-primitives` 的 `Toast`（`createPortal` 到 body、`role="alert"`、`--dsh-toast-hold` 同时驱动
// 卸载计时与淡出动画），视觉是 `Toast.css.ts` —— 重写自上游 `ui-primitives` 的 `Toast.module.css`（不再 import
// 上游表，token 换 our semantic）；组件带 `data-role="toast"`。
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "../icons/icons.tsx";
import { toastActionStyle, toastIconRecipe, toastStyle, toastTextStyle } from "./Toast.css.ts";

/** 淡出前保持全不透明的缺省时长（毫秒）。 */
const HOLD_MS = 3000;
/** 淡出时长（毫秒）：与 `Toast.css.ts` 里那条延迟淡出动画的 1000ms 一致。 */
const FADE_MS = 1000;

/** 横幅里的内联动作（在文案之后接成一句话）。 */
export interface ToastAction {
  /** 动作文案（本地化）。 */
  readonly label: string;
  /** 动作前的连接词（如「或」）。 */
  readonly prefix?: string;
  /** 点击时由 owner 处理（如撤销刚才上报的改动，再卸载横幅）。 */
  readonly onClick: () => void;
}

export interface ToastProps {
  /** 已本地化的横幅文案。 */
  readonly text: string;
  /** 前导图标（如警告）；`tone="success"` 时被自带的勾图标取代。 */
  readonly icon?: ReactNode | undefined;
  /** `success`：前导图标换成成功勾；缺省按警告色。 */
  readonly tone?: "success" | undefined;
  /** 横幅横向居中对齐的锚点元素（如输入框卡片）；缺省按视口居中。 */
  readonly anchor?: HTMLElement | null | undefined;
  /** 淡出前的保持时长（毫秒，缺省 3000）：文案越长给得越久。 */
  readonly holdMs?: number | undefined;
  /** 文案之后的内联动作。 */
  readonly actions?: readonly ToastAction[] | undefined;
  /** 淡出完成后调用一次（在这里卸载横幅）。 */
  readonly onDone: () => void;
}

/**
 * 画一条顶部横幅（经 body portal，不受祖先的 transform / filter 困住）。
 * @param props - 文案、图标、色调、锚点、保持时长、内联动作与完成回调。
 * @returns 浮在页面上方的横幅。
 */
export function Toast({
  text,
  icon,
  tone,
  anchor,
  holdMs = HOLD_MS,
  actions,
  onDone,
}: ToastProps): ReactNode {
  const latestOnDone = useRef(onDone);
  useLayoutEffect(() => {
    latestOnDone.current = onDone;
  }, [onDone]);
  useEffect(() => {
    const timer = setTimeout(() => {
      latestOnDone.current();
    }, holdMs + FADE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [holdMs]);
  // 锚点居中：只在本条横幅的几秒寿命内量一次并跟窗口缩放。
  const [left, setLeft] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (anchor === null || anchor === undefined) return undefined;
    const measure = (): void => {
      const rect = anchor.getBoundingClientRect();
      setLeft(rect.left + rect.width / 2);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
    };
  }, [anchor]);
  return createPortal(
    <div
      className={toastStyle}
      role="alert"
      data-role="toast"
      style={
        {
          ...(left === null ? {} : { left }),
          "--dsh-toast-hold": `${String(holdMs)}ms`,
        } as CSSProperties
      }
    >
      {tone === "success" ? (
        <span className={toastIconRecipe({ tone: "success" })} aria-hidden>
          <Check size={16} strokeWidth={1.5} aria-hidden="true" />
        </span>
      ) : (
        icon !== undefined && (
          <span className={toastIconRecipe({ tone: "warning" })} aria-hidden>
            {icon}
          </span>
        )
      )}
      <span className={toastTextStyle}>
        {text}
        {actions?.map((action) => (
          <Fragment key={action.label}>
            {action.prefix}
            <button type="button" className={toastActionStyle} onClick={action.onClick}>
              {action.label}
            </button>
          </Fragment>
        ))}
      </span>
    </div>,
    document.body,
  );
}
