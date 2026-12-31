// 视图行（会话 / 统计）：`PageLayout` 的 `subtitle` 那一格——页头里标题行下面那一行，不随内容滚。
//
// 底线归页头那一列（`PageLayout` 页头的 `border-bottom`）：这里不再自己画一条，选中条（`Tabs` 的 `::after`）
// 就压在页头底线上。两侧内距由 `PageLayout` 的附属行对齐内容列。
import { Tabs, type TabsOption } from "@morlay/zephyr-ui";
import type { ReactNode } from "react";
import type { PageView } from "./conversation-manager.route.ts";
import type { ConversationManagerTranslate } from "./locales.ts";

/** 视图行的 props。 */
export interface ConversationNavTabsProps {
  t: ConversationManagerTranslate;
  /** 当前视图（真源是地址；没有路由行时页面自己存）。 */
  view: PageView;
  /** 换视图（路由行在时写地址）。 */
  onView: (next: PageView) => void;
}

/**
 * 画视图行（会话 / 统计两层视图）。
 * @param props - 字典、当前视图与换视图回调。
 * @returns 视图行元素。
 */
export function ConversationNavTabs({ t, view, onView }: ConversationNavTabsProps): ReactNode {
  const tabs: readonly TabsOption<PageView>[] = [
    { value: "sessions", label: t("view.sessions") },
    { value: "usage", label: t("view.usage") },
  ];
  return <Tabs label={t("view.label")} value={view} tabs={tabs} onChange={onView} />;
}
