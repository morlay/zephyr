// Toast 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Button, Toast } from "@morlay/zephyr-ui";
import { TriangleAlert } from "lucide-react";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

type ToastKind = "success" | "warning";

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
          icon={<TriangleAlert size={16} strokeWidth={1.5} aria-hidden="true" />}
          holdMs={1500}
          actions={[{ label: "重试", prefix: "或", onClick: clear }]}
          onDone={clear}
        />
      ) : null}
    </>
  );
}

export const meta = { description: "顶部横幅：短暂提示与报错，从页顶滑入后自动卸载" };

/**
 * Toast 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="Toast"
      note="顶部横幅：淡出后 onDone 卸载（holdMs 1.5s + 淡出 1s）"
      states={["success", "warning + 内联动作"]}
    >
      <GalleryCell state="点击触发">
        <ToastDemo />
      </GalleryCell>
    </GalleryDemo>
  );
};
