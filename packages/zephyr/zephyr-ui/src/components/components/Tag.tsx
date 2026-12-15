// 标签：只读胶囊（可选中的那个是按钮，不是标签）。行为没有——它只是个带配色的容器。
// 视觉直接吃上游 `ui-primitives` 的 `Tag.module.css`（`--dsw-*` token），本包只补 `data-role` 身份标记。

import type { ReactNode } from "react";
import css from "@deepseek-ai/dsh-client-ui-primitives/src/client/Tag.module.css";
import { classes } from "../classes.ts";

/** 配色档：每档一条上游的 `--dsw-*` token 家族。 */
export type TagTone =
  /** 细描边 + 三级文字：只读的缺省档。 */
  | "outline"
  /** 反色填充：一组里只有一个，标出当前选中。 */
  | "solid"
  /** 平台灰填充：没有状态含义的中性事实。 */
  | "neutral"
  /** 只有文字、没有填充：比 `neutral` 更轻的事实。 */
  | "quiet"
  /** 绿色 tint：健康 / 已启用。 */
  | "success"
  /** 蓝色 tint：信息分类，不是健康度。 */
  | "info"
  /** 琥珀 tint：需要注意，还不是失败。 */
  | "warning"
  /** 红色 tint：失败。 */
  | "danger";

export interface TagProps {
  /** 用哪一档配色；缺省 `outline`。 */
  tone?: TagTone;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  /** 文案（由渲染点自己本地化）。 */
  children?: ReactNode;
}

/**
 * 画一个只读标签。
 * @param props - 配色档、摆放类与文案。
 * @returns 标签元素。
 */
export function Tag({ tone = "outline", className, children }: TagProps): ReactNode {
  return (
    <span className={classes(css.tag, className)} data-role="tag" data-tone={tone}>
      {children}
    </span>
  );
}
