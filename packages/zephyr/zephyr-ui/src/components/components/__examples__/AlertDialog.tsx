// AlertDialog 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { AlertDialog } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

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

export const meta = { description: "警示对话框：打断当前操作、等一个确认回答的模态" };

/**
 * AlertDialog 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <AlertDialogDemo />;
};
