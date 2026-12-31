// Tabs 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Tabs, TabsPanel, Text } from "@morlay/zephyr-ui";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

type TabValue = "overview" | "activity" | "archived";

const TABS: readonly { value: TabValue; label: string; disabled?: boolean }[] = [
  { value: "overview", label: "概览" },
  { value: "activity", label: "活动" },
  { value: "archived", label: "归档", disabled: true },
];

function TabsDemo(): ReactNode {
  const [value, setValue] = useState<TabValue>("overview");
  return (
    <Tabs label="组件面板视图" value={value} tabs={TABS} onChange={setValue}>
      <TabsPanel value="overview">
        <Text size="sm" tone="secondary">
          概览面板
        </Text>
      </TabsPanel>
      <TabsPanel value="activity">
        <Text size="sm" tone="secondary">
          活动面板
        </Text>
      </TabsPanel>
      <TabsPanel value="archived">
        <Text size="sm" tone="secondary">
          归档面板
        </Text>
      </TabsPanel>
    </Tabs>
  );
}

export const meta = { description: "视图 tab 行：选中、方向键走位与面板切换" };

/**
 * Tabs 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="Tabs"
      note="视图 tab 行 + TabsPanel：点击或方向键切换"
      states={["selected", "disabled tab（仍可聚焦）", "tab panel"]}
    >
      <GalleryCell state="可切换（含禁用格）">
        <TabsDemo />
      </GalleryCell>
    </GalleryDemo>
  );
};
