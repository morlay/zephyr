// 结构、层级与流程族的陈列数据（批 5）：ToggleGroup / ScrollArea / Toolbar / Stepper / Carousel /
// NavigationMenu / Menubar / Drawer / AlertDialog / Tree / Waterfall / TriggerMenu。
import { useState, type ReactNode } from "react";
import {
  AlertDialog,
  Carousel,
  Drawer,
  Menubar,
  NavigationMenu,
  ScrollArea,
  Stepper,
  ToggleGroup,
  Toolbar,
  Tree,
  TriggerMenu,
  Waterfall,
  type MenubarMenu,
  type NavigationMenuSection,
  type StepperStep,
  type ToggleGroupOption,
  type ToolbarItem,
  type TreeNode,
  type TriggerMenuProps,
  type WaterfallItem,
} from "../../components/components/index.ts";
import { GalleryCell, GalleryDemo } from "../GalleryDemo.tsx";

const ALIGN_OPTIONS: readonly ToggleGroupOption[] = [
  { value: "start", label: "左对齐" },
  { value: "center", label: "居中" },
  { value: "end", label: "右对齐" },
  { value: "justify", label: "两端对齐（禁用）", disabled: true },
];

/** 可选中胶囊组：单选 / 多选 / 禁用。 */
function ToggleGroupDemo(): ReactNode {
  const [single, setSingle] = useState<readonly string[]>(["start"]);
  const [multi, setMulti] = useState<readonly string[]>(["start", "end"]);
  return (
    <GalleryDemo
      name="ToggleGroup"
      note="一组共享同一份值的胶囊：一个 tab 停点，方向键在组内走位"
      states={["single（一颗）", "multiple（两颗）", "disabled（整组）"]}
    >
      <GalleryCell state="single（可交互）">
        <ToggleGroup
          label="文本对齐（单选）"
          options={ALIGN_OPTIONS}
          value={single}
          onChange={setSingle}
        />
      </GalleryCell>
      <GalleryCell state="multiple">
        <ToggleGroup
          label="文本对齐（多选）"
          options={ALIGN_OPTIONS}
          value={multi}
          onChange={setMulti}
          multiple
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <ToggleGroup
          label="文本对齐（禁用）"
          options={ALIGN_OPTIONS}
          value={["center"]}
          onChange={() => {}}
          disabled
        />
      </GalleryCell>
      <GalleryCell state="vertical">
        <ToggleGroup
          label="文本对齐（竖排）"
          options={ALIGN_OPTIONS}
          value={single}
          onChange={setSingle}
          orientation="vertical"
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 滚动区：自带滚动条的容器（悬停可见 / 始终可见）。 */
function ScrollAreaDemo(): ReactNode {
  const rows = Array.from({ length: 12 }, (_, index) => `第 ${index + 1} 行 · 滚动区里的内容`);
  return (
    <GalleryDemo
      name="ScrollArea"
      note="视口内滚动，滚动条由 ui-sdk 画在视口边缘（悬停或滚动时出现）"
      states={["hover（悬停可见）", "always（始终可见）"]}
    >
      <GalleryCell state="hover">
        <ScrollArea label="会话记录（悬停可见）" maxHeight={140}>
          {rows.map((row) => (
            <span key={row}>{row}</span>
          ))}
        </ScrollArea>
      </GalleryCell>
      <GalleryCell state="always">
        <ScrollArea label="会话记录（始终可见）" type="always" maxHeight={140}>
          {rows.map((row) => (
            <span key={row}>{row}</span>
          ))}
        </ScrollArea>
      </GalleryCell>
    </GalleryDemo>
  );
}

const TOOLBAR_ITEMS: readonly ToolbarItem[] = [
  { kind: "button", value: "bold", label: "加粗" },
  { kind: "button", value: "italic", label: "斜体" },
  { kind: "separator", value: "sep-1" },
  { kind: "button", value: "link", label: "链接" },
  { kind: "button", value: "code", label: "代码（禁用）", disabled: true },
];

/** 工具栏：横排 / 竖排 / 整条禁用。 */
function ToolbarDemo(): ReactNode {
  const [last, setLast] = useState("");
  return (
    <GalleryDemo
      name="Toolbar"
      note="一排可走位的控件：一个 tab 停点，方向键在控件间移动"
      states={["horizontal", "vertical", "disabled（整条）", "按下回调"]}
    >
      <GalleryCell state="horizontal">
        <Toolbar
          label="文本工具"
          items={TOOLBAR_ITEMS}
          onAction={(value) => {
            setLast(value);
          }}
        />
        <span data-role="gallery-echo">{last === "" ? "未按" : `按了 ${last}`}</span>
      </GalleryCell>
      <GalleryCell state="vertical">
        <Toolbar label="文本工具（竖排）" items={TOOLBAR_ITEMS} orientation="vertical" />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Toolbar label="文本工具（禁用）" items={TOOLBAR_ITEMS} disabled />
      </GalleryCell>
    </GalleryDemo>
  );
}

const STEPS: readonly StepperStep[] = [
  {
    value: "address",
    title: "地址",
    description: "收货地",
    content: <span>填写收货地址与联系方式。</span>,
  },
  {
    value: "payment",
    title: "支付",
    description: "付款方式",
    content: <span>选择付款方式并确认金额。</span>,
  },
  { value: "review", title: "确认", content: <span>核对订单后提交。</span> },
];

/** 步骤条：当前步 / 面板 / 上一步下一步。 */
function StepperDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("payment");
  return (
    <GalleryDemo
      name="Stepper"
      note="当前步、可达性与 roving tabindex 归 ui-sdk；点击步骤或上一步 / 下一步切换"
      states={["complete", "current", "upcoming", "previous 禁用（第一步）"]}
    >
      <GalleryCell state="horizontal（可交互）">
        <Stepper
          label="结账流程"
          steps={STEPS}
          value={value}
          onValueChange={setValue}
          previousLabel="上一步"
          nextLabel="下一步"
        />
      </GalleryCell>
      <GalleryCell state="linear（只能按顺序走）">
        <Stepper
          label="结账流程（顺序）"
          steps={STEPS}
          value="address"
          linear
          onValueChange={() => {}}
          previousLabel="上一步"
          nextLabel="下一步"
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 轮播：三张幻灯片，上一页 / 下一页与指示点。 */
function CarouselDemo(): ReactNode {
  const [page, setPage] = useState(0);
  const slides = [
    { value: "one", content: <span>第一张：按会话的 token 用量计费。</span> },
    { value: "two", content: <span>第二张：每个工作区默认 20 个并发会话。</span> },
    { value: "three", content: <span>第三张：账单每小时汇总一次。</span> },
  ];
  return (
    <GalleryDemo
      name="Carousel"
      note="吸附滚动与键盘归 ui-sdk；视口与幻灯片的内联几何也由它给"
      states={["第一页（previous 禁用）", "第二页", "第三页（next 禁用）"]}
    >
      <GalleryCell state="可交互">
        <Carousel
          label="计费说明"
          slides={slides}
          page={page}
          onPageChange={setPage}
          previousLabel="上一页"
          nextLabel="下一页"
          indicatorsLabel="幻灯片页码"
        />
        <span data-role="gallery-echo">{`第 ${page + 1} 页`}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

const NAV_SECTIONS: readonly NavigationMenuSection[] = [
  {
    value: "guides",
    label: "指南",
    links: [
      { value: "intro", label: "介绍", href: "#intro", description: "从零开始" },
      { value: "styling", label: "样式", href: "#styling", description: "token 与 CSS Modules" },
    ],
  },
  {
    value: "reference",
    label: "参考",
    links: [{ value: "api", label: "API", href: "#api" }],
  },
];

/** 导航菜单：点触发器展开共享面板。 */
function NavigationMenuDemo(): ReactNode {
  return (
    <GalleryDemo
      name="NavigationMenu"
      note="点触发器或悬停展开面板（Escape 收起）；当前页的链接挂 aria-current"
      states={["closed", "open（点击 / 悬停）", "current 链接"]}
    >
      <GalleryCell state="可交互">
        <NavigationMenu label="文档导航" sections={NAV_SECTIONS} currentHref="#intro" />
      </GalleryCell>
    </GalleryDemo>
  );
}

const MENUS: readonly MenubarMenu[] = [
  {
    value: "file",
    label: "文件",
    items: [
      { id: "new", label: "新建会话" },
      { id: "open", label: "打开…" },
      { type: "separator", id: "sep-1" },
      { id: "delete", label: "删除会话", danger: true },
    ],
  },
  {
    value: "edit",
    label: "编辑",
    items: [
      { id: "undo", label: "撤销" },
      { id: "redo", label: "重做", disabled: true },
    ],
  },
];

/** 菜单栏：两只菜单，面板里是行。 */
function MenubarDemo(): ReactNode {
  const [selected, setSelected] = useState("new");
  return (
    <GalleryDemo
      name="Menubar"
      note="桌面应用的菜单栏：点触发器打开面板（面板行与材质走上游 Menu 的表）"
      states={["closed", "open（点触发器）", "selected 行", "danger / disabled 行"]}
    >
      <GalleryCell state="可交互">
        <Menubar label="应用菜单" menus={MENUS} selectedId={selected} onSelect={setSelected} />
        <span data-role="gallery-echo">{`选中 ${selected}`}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 抽屉：从右侧滑出的面板。 */
function DrawerDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <GalleryDemo
      name="Drawer"
      note="点触发器打开：焦点陷阱、Escape、点遮罩与滑动都归 ui-sdk"
      states={["closed（初始）", "open（点击打开）", "close 按钮"]}
    >
      <GalleryCell state="可交互">
        <Drawer
          open={open}
          onOpenChange={setOpen}
          trigger="筛选"
          title="筛选条件"
          description="按状态过滤当前列表"
          closeLabel="完成"
        >
          <span>正文：只显示未读、且属于当前工作区的会话。</span>
        </Drawer>
        <span data-role="gallery-echo">{open ? "打开" : "关着"}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 警示对话框：危险档与普通档。 */
function AlertDialogDemo(): ReactNode {
  const [dangerOpen, setDangerOpen] = useState(false);
  const [plainOpen, setPlainOpen] = useState(false);
  return (
    <GalleryDemo
      name="AlertDialog"
      note="打断当前操作、等一个回答：Escape 取消，两个回答各走自己的回调"
      states={["closed", "open（danger 档）", "open（普通档）"]}
    >
      <GalleryCell state="可交互（danger 档）">
        <AlertDialog
          open={dangerOpen}
          onOpenChange={setDangerOpen}
          trigger="删除会话"
          title="删除这个会话？"
          description="会话与它的记录会一起消失，找不回来。"
          confirmLabel="删除"
          cancelLabel="取消"
          tone="danger"
        />
        <span data-role="gallery-echo">{dangerOpen ? "打开" : "关着"}</span>
      </GalleryCell>
      <GalleryCell state="可交互（普通档）">
        <AlertDialog
          open={plainOpen}
          onOpenChange={setPlainOpen}
          trigger="放弃草稿"
          title="放弃未保存的修改？"
          confirmLabel="放弃"
          cancelLabel="继续编辑"
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

const TREE_ITEMS: readonly TreeNode[] = [
  {
    value: "src",
    label: "src",
    children: [
      { value: "src/index.ts", label: "index.ts" },
      {
        value: "src/components",
        label: "components",
        children: [{ value: "src/components/Button.tsx", label: "Button.tsx" }],
      },
    ],
  },
  { value: "readme", label: "README.md" },
  { value: "lock", label: "pnpm-lock.yaml（禁用）", disabled: true },
];

/** 树：展开折叠 + 选中。 */
function TreeDemo(): ReactNode {
  const [expanded, setExpanded] = useState<readonly string[]>(["src"]);
  const [value, setValue] = useState<string | null>("src/index.ts");
  return (
    <GalleryDemo
      name="Tree"
      note="点展开箭头开合分支、点行选中；方向键走位归 ui-sdk"
      states={["expanded / collapsed", "selected", "disabled 行"]}
    >
      <GalleryCell state="可交互">
        <Tree
          label="项目文件"
          items={TREE_ITEMS}
          expanded={expanded}
          onExpandedChange={setExpanded}
          value={value}
          onValueChange={setValue}
        />
        <span data-role="gallery-echo">{value === null ? "未选" : `选中 ${value}`}</span>
      </GalleryCell>
      <GalleryCell state="disabled（整棵）">
        <Tree label="项目文件（禁用）" items={TREE_ITEMS} expanded={["src"]} disabled />
      </GalleryCell>
    </GalleryDemo>
  );
}

const TRACE: readonly WaterfallItem[] = [
  {
    value: "checkout",
    label: "POST /checkout",
    start: 0,
    duration: 920,
    children: [
      { value: "auth", label: "auth.verify", start: 12, duration: 64 },
      {
        value: "cart",
        label: "cart.load",
        start: 80,
        duration: 310,
        children: [{ value: "cart-db", label: "db.query carts", start: 96, duration: 140 }],
      },
    ],
  },
  { value: "script", label: "app.js", start: 340, duration: 410 },
];

/** 瀑布图：共享时间轴的 span 行与条。 */
function WaterfallDemo(): ReactNode {
  const [expanded, setExpanded] = useState<readonly string[]>(["checkout"]);
  const [value, setValue] = useState<string | null>(null);
  return (
    <GalleryDemo
      name="Waterfall"
      note="条的位置与长度读 ui-sdk 写的 --waterfall-start / --waterfall-size"
      states={["expanded / collapsed", "selected", "刻度"]}
    >
      <GalleryCell state="可交互">
        <Waterfall
          label="网络请求"
          items={TRACE}
          expanded={expanded}
          onExpandedChange={setExpanded}
          value={value}
          onValueChange={setValue}
          nameLabel="名称"
          timelineLabel="时间轴"
        />
        <span data-role="gallery-echo">{value === null ? "未选" : `选中 ${value}`}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

const TRIGGERS: TriggerMenuProps["triggers"] = [
  {
    char: "@",
    items: [
      { value: "ada", label: "Ada Lovelace" },
      { value: "grace", label: "Grace Hopper" },
      { value: "kofi", label: "Kofi Mensah" },
    ],
  },
  { char: "/", boundary: "start", items: ["away", "remind", "status"] },
];

/** 触发菜单：打 @ 或 / 出建议（建议清单由 ui-sdk 渲染，样式钩子是 data-slot）。 */
function TriggerMenuDemo(): ReactNode {
  const [text, setText] = useState("");
  return (
    <GalleryDemo
      name="TriggerMenu"
      note="在输入框里打 @ 或 / 出建议；键盘在字段里走位、Enter 插入（浮层归 ui-sdk）"
      states={["idle", "open（打触发词）", "empty"]}
    >
      <GalleryCell state="可交互">
        <TriggerMenu
          triggers={TRIGGERS}
          label="消息"
          placeholder="输入 @ 提及成员，/ 调命令…"
          value={text}
          onValueChange={setText}
        />
        <span data-role="gallery-echo">{text === "" ? "空" : text}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

/**
 * 结构、层级与流程那一段的陈列数据。
 * @returns 组件名 → 卡片。
 */
export function structureDemos(): Readonly<Record<string, () => ReactNode>> {
  return {
    AlertDialog: () => <AlertDialogDemo />,
    Carousel: () => <CarouselDemo />,
    Drawer: () => <DrawerDemo />,
    Menubar: () => <MenubarDemo />,
    NavigationMenu: () => <NavigationMenuDemo />,
    ScrollArea: () => <ScrollAreaDemo />,
    Stepper: () => <StepperDemo />,
    ToggleGroup: () => <ToggleGroupDemo />,
    Toolbar: () => <ToolbarDemo />,
    Tree: () => <TreeDemo />,
    TriggerMenu: () => <TriggerMenuDemo />,
    Waterfall: () => <WaterfallDemo />,
  };
}
