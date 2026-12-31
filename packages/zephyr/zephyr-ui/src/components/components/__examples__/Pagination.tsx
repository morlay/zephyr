// Pagination 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Pagination } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function PaginationDemo(): ReactNode {
  const [page, setPage] = useState(1);
  const [gapPage, setGapPage] = useState(5);
  return (
    <GalleryDemo
      name="Pagination"
      note="页码 + 上一页 / 下一页：点一项回调下一页，当前页 aria-current=page"
      states={["第一页（上一页禁用）", "中间页（带省略号）", "disabled"]}
    >
      <GalleryCell state="可切换">
        <Pagination
          page={page}
          pageCount={5}
          label="结果分页"
          previousLabel="上一页"
          nextLabel="下一页"
          onChange={setPage}
        />
        <span data-role="gallery-echo">第 {page} 页</span>
      </GalleryCell>
      <GalleryCell state="中间页（带省略号）">
        <Pagination
          page={gapPage}
          pageCount={10}
          label="结果分页（多页）"
          previousLabel="上一页"
          nextLabel="下一页"
          onChange={setGapPage}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Pagination
          page={3}
          pageCount={5}
          label="结果分页（禁用）"
          previousLabel="上一页"
          nextLabel="下一页"
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "分页：上一页 / 页码 / 省略号 / 下一页" };

/**
 * Pagination 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <PaginationDemo />;
};
