// Carousel 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Carousel } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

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

export const meta = { description: "轮播：一页一张幻灯片，带上一页 / 下一页与指示点" };

/**
 * Carousel 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <CarouselDemo />;
};
