// 场景三：弹窗 / 抽屉确认流程——Drawer（筛选表单）+ AlertDialog（二次确认）+ Button + Toast
// 搭成的一条「先筛、再删、再回执」的流程：抽屉里改筛选项、确认框等一个回答、删完给横幅。
import { useState, type ReactNode } from "react";
import {
  AlertDialog,
  Button,
  Checkbox,
  Drawer,
  Row,
  Select,
  Stack,
  Switch,
  Text,
  Toast,
  type SelectOption,
} from "@morlay/zephyr-ui";

const SCOPE_OPTIONS: readonly SelectOption[] = [
  { value: "workspace", label: "当前工作区" },
  { value: "mine", label: "只看我参与的" },
  { value: "all", label: "全部（需要管理权限）", disabled: true },
];

/**
 * 弹窗 / 抽屉确认流程场景。
 * @returns 触发按钮、抽屉、确认框与回执横幅。
 */

/** 场景元数据：首页按 `order` 排序，`components` 是它引到的组件（首页据此画组件入口）。 */
export const meta = {
  order: 30,
  title: "弹窗与抽屉确认流程",
  description:
    "Drawer 装筛选表单，AlertDialog 等一个回答，Toast 给删除回执：两个浮层的开合都真走状态。",
  components: ["Drawer", "AlertDialog", "Select", "Switch", "Checkbox", "Button", "Toast"],
} as const;

export function Scene(): ReactNode {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [scope, setScope] = useState<string | null>("workspace");
  const [unreadOnly, setUnreadOnly] = useState(true);
  const [onlyMine, setOnlyMine] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleted, setDeleted] = useState(0);
  const [toast, setToast] = useState(false);
  return (
    <>
      <Stack gap={12} boxed pad="card" data-role="gallery-scene-confirm">
        <Row gap={8} align="center" wrap>
          <Drawer
            open={drawerOpen}
            onOpenChange={setDrawerOpen}
            trigger="筛选"
            title="筛选条件"
            description="按范围与未读过滤当前列表"
            closeLabel="完成"
          >
            <Stack gap={12}>
              <Row gap={12} align="center" wrap>
                <Text size="sm" tone="secondary">
                  范围
                </Text>
                <Select
                  label="筛选范围"
                  value={scope}
                  options={SCOPE_OPTIONS}
                  placeholder="选一个范围"
                  onChange={setScope}
                />
              </Row>
              <Switch checked={unreadOnly} label="只显示未读" onChange={setUnreadOnly} />
              <Checkbox checked={onlyMine} label="只看我参与的" onChange={setOnlyMine} />
              <Text size="sm" tone="secondary">
                {`当前筛选：${scope ?? "未选"} · ${unreadOnly ? "只显示未读" : "全部"} · ${onlyMine ? "只看我参与的" : "全部会话"}`}
              </Text>
            </Stack>
          </Drawer>
          <AlertDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            trigger="删除会话"
            title="删除这个会话？"
            description="会话与它的记录会一起消失，找不回来。"
            confirmLabel="删除"
            cancelLabel="取消"
            tone="danger"
            onConfirm={() => {
              setDeleted(deleted + 1);
              setToast(true);
            }}
          />
          <Button
            variant="outline"
            onClick={() => {
              setDrawerOpen(true);
            }}
          >
            打开筛选抽屉
          </Button>
        </Row>
        <Row gap={12} align="center" wrap>
          <Text size="sm" tone="secondary">
            抽屉：
          </Text>
          <span data-role="gallery-echo">{drawerOpen ? "打开" : "关着"}</span>
          <Text size="sm" tone="secondary">
            确认框：
          </Text>
          <span data-role="gallery-echo-2">{confirmOpen ? "打开" : "关着"}</span>
          <Text size="sm" tone="secondary">
            已删除：
          </Text>
          <span data-role="gallery-echo-3">{String(deleted)}</span>
        </Row>
      </Stack>
      {toast ? (
        <Toast
          text="会话已删除"
          tone="success"
          holdMs={1500}
          onDone={() => {
            setToast(false);
          }}
        />
      ) : null}
    </>
  );
}
