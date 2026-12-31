// Avatar 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Avatar } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function AvatarDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Avatar"
      note="圆形头像：没有照片时显示字母，三档尺寸走 data-size"
      states={["sm", "md", "lg", "图片（alt 作名字）"]}
    >
      <GalleryCell state="字母回退（三档）">
        <Avatar alt="Ada Lovelace" fallback="AL" size="sm" />
        <Avatar alt="Ada Lovelace" fallback="AL" />
        <Avatar alt="Ada Lovelace" fallback="AL" size="lg" />
      </GalleryCell>
      <GalleryCell state="图片">
        <Avatar
          src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%23777'/%3E%3C/svg%3E"
          alt="Ada Lovelace"
          fallback="AL"
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "头像：有图显示图，缺图或加载失败时回退成字母" };

/**
 * Avatar 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <AvatarDemo />;
};
