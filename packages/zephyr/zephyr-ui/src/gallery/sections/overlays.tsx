// 浮层与视图切换的陈列数据：Menu / MenuItemButton / Modal / Tooltip / Toast / Tabs / TabsPanel /
// Select / Combobox / Autocomplete / Command。
// 这些件都能真交互（打开菜单、开关模态框、切 tab、弹横幅、下拉选一项、打字过滤）。
import { useState, type ReactNode } from "react";
import {
  Autocomplete,
  Button,
  Combobox,
  Command,
  IconButton,
  Menu,
  MenuItemButton,
  Modal,
  Select,
  Tabs,
  TabsPanel,
  Toast,
  Tooltip,
  type CommandEntry,
  type MenuEntry,
} from "../../components/components/index.ts";
import {
  IconRefreshOutlineRegular,
  IconSearchOutlineRegular,
  IconSettingsOutlineMedium,
  IconWarningOutlineRegular,
} from "../../components/icons/icons.tsx";
import { Row, Text } from "../../components/layouts/index.ts";
import { GalleryCell, GalleryDemo } from "../GalleryDemo.tsx";
import css from "../gallery.module.css";

const MENU_ITEMS: readonly MenuEntry[] = [
  { id: "copy", label: "复制", description: "复制到剪贴板" },
  { id: "rename", label: "重命名" },
  { type: "separator", id: "sep" },
  { type: "label", id: "more", text: "更多" },
  { id: "archive", label: "归档", disabled: true },
  { id: "delete", label: "删除", danger: true },
];

const ANCHOR_ITEMS: readonly MenuEntry[] = [
  { id: "save-default", label: "保存为默认" },
  { id: "save-as", label: "另存为" },
];

type TabValue = "overview" | "activity" | "archived";

const SELECT_OPTIONS = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
  { value: "month", label: "月", disabled: true },
];

const COMBOBOX_OPTIONS = [
  { value: "cn", label: "中国" },
  { value: "jp", label: "日本" },
  { value: "kr", label: "韩国", disabled: true },
];

const SUGGESTIONS = ["深度求索", "深度学习的书", "深度工作"];

const COMMANDS: readonly CommandEntry[] = [
  { value: "new-chat", label: "新建对话", shortcut: "mod+n" },
  { value: "archive", label: "归档对话" },
  { value: "delete", label: "删除对话", disabled: true },
];

const TABS: readonly { value: TabValue; label: string; disabled?: boolean }[] = [
  { value: "overview", label: "概览" },
  { value: "activity", label: "活动" },
  { value: "archived", label: "归档", disabled: true },
];

type ToastKind = "success" | "warning";

/** 数据行菜单：点击打开、选中或 Escape / 外部点击关闭。 */
function DataMenuDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Menu
      open={open}
      selectedId="copy"
      items={MENU_ITEMS}
      onSelect={() => {
        setOpen(false);
      }}
      onClose={() => {
        setOpen(false);
      }}
      anchor={
        <Button
          variant="outline"
          icon={<IconSettingsOutlineMedium />}
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          打开数据行菜单
        </Button>
      }
    />
  );
}

/** 组件行菜单：`MenuItemButton` 子节点 + 禁用原因。 */
function ItemMenuDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Menu
      open={open}
      onClose={() => {
        setOpen(false);
      }}
      anchor={
        <Button
          variant="outline"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          打开组件行菜单
        </Button>
      }
    >
      <MenuItemButton
        description="带第二行说明的两行行"
        onSelect={() => {
          setOpen(false);
        }}
      >
        新建对话
      </MenuItemButton>
      <MenuItemButton disabled disabledReason="需要先登录" onSelect={() => {}}>
        归档
      </MenuItemButton>
      <MenuItemButton
        danger
        onSelect={() => {
          setOpen(false);
        }}
      >
        删除工作区
      </MenuItemButton>
    </Menu>
  );
}

/** 模态框：普通档与 warning 档各一个打开入口。 */
function ModalDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  const [warningOpen, setWarningOpen] = useState(false);
  const close = (): void => {
    setOpen(false);
  };
  const closeWarning = (): void => {
    setWarningOpen(false);
  };
  return (
    <>
      <Button
        variant="primary"
        onClick={() => {
          setOpen(true);
        }}
      >
        打开模态框
      </Button>
      <Button
        variant="outline"
        tone="danger"
        onClick={() => {
          setWarningOpen(true);
        }}
      >
        打开 warning 模态框
      </Button>
      <Modal
        open={open}
        onClose={close}
        title="删除这个工作区？"
        closeLabel="关闭"
        description="删除后会话与文件都会移除，这个动作不能撤销。"
        footer={
          <Row gap={8} justify="end">
            <Button variant="ghost" onClick={close}>
              取消
            </Button>
            <Button variant="primary" tone="danger" onClick={close}>
              删除
            </Button>
          </Row>
        }
      >
        <Text size="md" tone="secondary">
          模态框正文：焦点陷阱、Escape 与遮罩点击都会走 onClose。
        </Text>
      </Modal>
      <Modal
        open={warningOpen}
        onClose={closeWarning}
        title="清空历史记录"
        tone="warning"
        closeLabel="关闭"
        footer={
          <Button variant="primary" onClick={closeWarning}>
            我知道了
          </Button>
        }
      />
    </>
  );
}

/** 横幅：成功档与警告档（带内联动作），淡出后由 onDone 卸载。 */
function ToastDemo(): ReactNode {
  const [toast, setToast] = useState<ToastKind | null>(null);
  const clear = (): void => {
    setToast(null);
  };
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setToast("success");
        }}
      >
        成功横幅
      </Button>
      <Button
        variant="outline"
        onClick={() => {
          setToast("warning");
        }}
      >
        警告横幅（带动作）
      </Button>
      {toast === "success" ? (
        <Toast text="已保存" tone="success" holdMs={1500} onDone={clear} />
      ) : null}
      {toast === "warning" ? (
        <Toast
          text="操作失败"
          icon={<IconWarningOutlineRegular />}
          holdMs={1500}
          actions={[{ label: "重试", prefix: "或", onClick: clear }]}
          onDone={clear}
        />
      ) : null}
    </>
  );
}

/** 下拉选择：点触发按钮打开浮层列表。 */
function SelectDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("week");
  return (
    <GalleryDemo
      name="Select"
      note="点击触发按钮打开浮层列表（popover 定位归 ui-sdk）；未选时显示 placeholder"
      states={["selected", "未选（placeholder）", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可切换">
        <Select
          label="时间粒度"
          value={value}
          options={SELECT_OPTIONS}
          placeholder="选一个粒度"
          onChange={setValue}
        />
        <span data-role="gallery-echo">{value ?? "空"}</span>
      </GalleryCell>
      <GalleryCell state="未选（placeholder）">
        <Select
          label="时间粒度（未选）"
          value={null}
          options={SELECT_OPTIONS}
          placeholder="选一个粒度"
          onChange={() => {}}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Select
          label="时间粒度（禁用）"
          value="day"
          options={SELECT_OPTIONS}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 组合框：可打字的输入框 + 过滤后的浮层列表。 */
function ComboboxDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("cn");
  return (
    <GalleryDemo
      name="Combobox"
      note="可打字的输入框：打字过滤、点一项选中、尾部按钮展开 / 收起"
      states={["selected", "未选", "无匹配（empty）", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可切换">
        <Combobox
          label="地区"
          toggleLabel="展开地区列表"
          emptyLabel="没有匹配的地区"
          placeholder="选一个地区"
          value={value}
          options={COMBOBOX_OPTIONS}
          onChange={setValue}
        />
        <span data-role="gallery-echo">{value ?? "空"}</span>
      </GalleryCell>
      <GalleryCell state="未选">
        <Combobox
          label="地区（未选）"
          toggleLabel="展开地区列表（未选）"
          emptyLabel="没有匹配的地区"
          placeholder="选一个地区"
          value={null}
          options={COMBOBOX_OPTIONS}
          onChange={() => {}}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Combobox
          label="地区（禁用）"
          toggleLabel="展开地区列表（禁用）"
          emptyLabel="没有匹配的地区"
          value="cn"
          options={COMBOBOX_OPTIONS}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 自动补全：文本即值，建议随输入过滤。 */
function AutocompleteDemo(): ReactNode {
  const [text, setText] = useState("");
  return (
    <GalleryDemo
      name="Autocomplete"
      note="文本即值：建议随输入过滤（匹配片段用主色文字标出），点一条把文本填成它"
      states={["default", "已填文本", "无匹配（empty）", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可打字">
        <Autocomplete
          label="搜索关键词"
          toggleLabel="展开建议"
          emptyLabel="没有匹配的建议"
          placeholder="输入关键词…"
          value={text}
          suggestions={SUGGESTIONS}
          onChange={setText}
        />
        <span data-role="gallery-echo">{text === "" ? "空" : text}</span>
      </GalleryCell>
      <GalleryCell state="已填文本">
        <Autocomplete
          label="搜索关键词（已填）"
          toggleLabel="展开建议（已填）"
          emptyLabel="没有匹配的建议"
          value="深度"
          suggestions={SUGGESTIONS}
          onChange={() => {}}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Autocomplete
          label="搜索关键词（禁用）"
          toggleLabel="展开建议（禁用）"
          emptyLabel="没有匹配的建议"
          value=""
          suggestions={SUGGESTIONS}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 指令面板：搜索框 + 始终打开的指令列表。 */
function CommandDemo(): ReactNode {
  const [last, setLast] = useState("");
  return (
    <GalleryDemo
      name="Command"
      note="搜索框 + 指令列表：打字过滤（不匹配的行挂 hidden）、上下键走位、Enter 或点击执行"
      states={["default", "正在跑（data-pending）", "无匹配（empty）", "disabled 指令"]}
    >
      <GalleryCell state="可交互">
        <Command
          label="搜索指令"
          emptyLabel="没有匹配的指令"
          placeholder="输入指令名…"
          commands={COMMANDS}
          onAction={setLast}
          className={css.block ?? ""}
        />
        <span data-role="gallery-echo">{last === "" ? "未执行" : last}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 视图 tab 行：点击或方向键切换，禁用的格仍可聚焦；带一个面板区。 */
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

/**
 * 浮层与视图切换那一段的陈列数据。
 * @returns 组件名 → 卡片。
 */
export function overlaysDemos(): Readonly<Record<string, () => ReactNode>> {
  return {
    Menu: () => (
      <GalleryDemo
        name="Menu"
        note="点击打开：选中 / 禁用 / 破坏性 / 分隔线 / 分组标题都在一份数据里"
        states={["closed（初始）", "open（点击打开）", "selected", "disabled", "danger"]}
      >
        <GalleryCell state="数据行菜单（可交互）">
          <DataMenuDemo />
        </GalleryCell>
        <GalleryCell state="组件行菜单（MenuItemButton，可交互）">
          <ItemMenuDemo />
        </GalleryCell>
        <GalleryCell state="open（常开，只看长相）">
          <Menu
            open
            anchor={
              <Button variant="outline" size="sm" aria-expanded>
                常开菜单
              </Button>
            }
            selectedId="save-default"
            items={ANCHOR_ITEMS}
          />
        </GalleryCell>
      </GalleryDemo>
    ),

    MenuItemButton: () => (
      <GalleryDemo
        name="MenuItemButton"
        note="组件行的菜单项：放进 Menu 的 children；禁用行可带原因"
        states={["default", "description", "disabled + disabledReason", "danger"]}
      >
        <GalleryCell state="常开菜单里的组件行（可点）">
          <ItemMenuDemo />
        </GalleryCell>
      </GalleryDemo>
    ),

    Modal: () => (
      <GalleryDemo
        name="Modal"
        note="点击打开：top layer 卡片 + 遮罩、焦点陷阱与归还"
        states={["closed（初始）", "open（点击打开）", "warning"]}
      >
        <GalleryCell state="普通档 / warning 档（可交互）">
          <ModalDemo />
        </GalleryCell>
      </GalleryDemo>
    ),

    Tooltip: () => (
      <GalleryDemo
        name="Tooltip"
        note="悬停或键盘聚焦锚点出现气泡；四个方向"
        states={["hover（悬停）", "focus-visible（Tab 聚焦）", "disabled（不弹）"]}
      >
        <GalleryCell state="side=top / right">
          <Tooltip label="重试" side="top">
            <IconButton label="重试">
              <IconRefreshOutlineRegular />
            </IconButton>
          </Tooltip>
          <Tooltip label="搜索（右侧气泡）" side="right">
            <IconButton label="搜索">
              <IconSearchOutlineRegular />
            </IconButton>
          </Tooltip>
        </GalleryCell>
        <GalleryCell state="disabled（不弹）">
          <Tooltip label="不会出现" side="bottom" disabled>
            <Button variant="outline" size="sm">
              提示已禁用
            </Button>
          </Tooltip>
        </GalleryCell>
      </GalleryDemo>
    ),

    Toast: () => (
      <GalleryDemo
        name="Toast"
        note="顶部横幅：淡出后 onDone 卸载（holdMs 1.5s + 淡出 1s）"
        states={["success", "warning + 内联动作"]}
      >
        <GalleryCell state="点击触发">
          <ToastDemo />
        </GalleryCell>
      </GalleryDemo>
    ),

    Tabs: () => (
      <GalleryDemo
        name="Tabs"
        note="视图 tab 行 + TabsPanel：点击或方向键切换"
        states={["selected", "disabled tab（仍可聚焦）", "tab panel"]}
      >
        <GalleryCell state="可切换（含禁用格）">
          <TabsDemo />
        </GalleryCell>
      </GalleryDemo>
    ),

    Select: () => <SelectDemo />,

    Combobox: () => <ComboboxDemo />,

    Autocomplete: () => <AutocompleteDemo />,

    Command: () => <CommandDemo />,

    TabsPanel: () => (
      <GalleryDemo
        name="TabsPanel"
        note="Tabs 的子面板：只有对应那一格选中时才渲染"
        states={["selected panel"]}
      >
        <GalleryCell state="与 Tabs 一起用">
          <TabsDemo />
        </GalleryCell>
      </GalleryDemo>
    ),
  };
}
