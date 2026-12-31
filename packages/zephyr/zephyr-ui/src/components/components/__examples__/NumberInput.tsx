// NumberInput 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { NumberInput } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function NumberInputDemo(): ReactNode {
  const [retries, setRetries] = useState<number | null>(2);
  return (
    <GalleryDemo
      name="NumberInput"
      note="数字输入：输入框 + 上下步进；按住连发、上下键与范围由 ui-sdk 绑定"
      states={["default", "到上界（max）", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可点击（0–5，步长 1）">
        <NumberInput
          value={retries}
          onChange={setRetries}
          label="重试次数"
          incrementLabel="加一档"
          decrementLabel="减一档"
          min={0}
          max={5}
        />
        <span data-role="gallery-echo">{retries === null ? "空" : String(retries)}</span>
      </GalleryCell>
      <GalleryCell state="到上界">
        <NumberInput
          value={5}
          onChange={() => {}}
          label="重试次数（到上界）"
          incrementLabel="加一档（到上界）"
          decrementLabel="减一档（到上界）"
          min={0}
          max={5}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <NumberInput
          value={2}
          onChange={() => {}}
          disabled
          label="锁死的数字输入"
          incrementLabel="加一档（禁用）"
          decrementLabel="减一档（禁用）"
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "数字输入：输入框加上 / 下两个步进按钮" };

/**
 * NumberInput 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = NumberInputDemo;
