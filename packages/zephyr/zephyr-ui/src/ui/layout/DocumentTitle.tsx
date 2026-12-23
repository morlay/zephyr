/* oxlint-disable react/hooks -- `usePanelInfo` / `useSessions` 是 root 位置的框架标准 seats（生命周期内稳定）。 */
// 浏览器标题跟着选中的 `main` 面板走（不因此重构整帧的订阅）。
//
// 对齐上游 `ui-layout/src/client/DocumentTitle.tsx`：`useSessions` / `usePanelInfo` 是 root 位置的
// 标准 seats（分别由会话域与本包的布局行提供），不经任何自造 hook。
import { useEffect } from "react";
import type { PropsRuntime } from "@deepseek-ai/dsh-client-ui-slots/client";

/** 浏览器标题投影收到的 props。 */
export type DocumentTitleProps = Pick<PropsRuntime<"root">, "useSessions" | "usePanelInfo"> & {
  /** 构建期配置或字典给的产品名。 */
  readonly productTitle: string;
};

/**
 * 把选中的会话标题投到浏览器标题上；卸载时还原产品名。
 * @param props - 会话标题的投影面。
 * @returns 不渲染任何内容。
 */
export function DocumentTitle({
  useSessions,
  usePanelInfo,
  productTitle,
}: DocumentTitleProps): null {
  const showSessionTitle = usePanelInfo((info) => info.activePanelId === null);
  const title = useSessions((state) => {
    const current = Object.values(state.byId).find(
      (session) => (session.retainedBy.mainView ?? 0) > 0,
    )?.id;
    return !showSessionTitle || current === undefined ? undefined : state.byId[current]?.title;
  });
  useEffect(() => {
    document.title = title === undefined ? productTitle : `${title} — ${productTitle}`;
    return () => {
      document.title = productTitle;
    };
  }, [productTitle, title]);
  return null;
}
