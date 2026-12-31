// ChoiceGroup 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { ChoiceGroup } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const SINGLE_OPTIONS = [
  { value: "a", label: "选项 A（推荐）", description: "带推荐后缀时显示推荐徽标" },
  { value: "b", label: "选项 B", description: "灰色补充说明" },
] as const;

const MULTI_OPTIONS = [
  { value: "x", label: "勾选 X" },
  { value: "y", label: "勾选 Y" },
] as const;

function ChoiceDemo(): ReactNode {
  const [single, setSingle] = useState<readonly string[]>(["a"]);
  const [multi, setMulti] = useState<readonly string[]>(["x"]);
  const [custom, setCustom] = useState("");
  return (
    <GalleryDemo
      name="ChoiceGroup"
      note="单选（序号方块）/ 多选（勾选框）；可带推荐徽标与自定义答案行"
      states={["selected", "disabled"]}
    >
      <GalleryCell state="单选 / 选中 + 推荐徽标">
        <ChoiceGroup
          options={SINGLE_OPTIONS}
          value={single}
          onChange={setSingle}
          recommendedLabel="推荐"
        />
      </GalleryCell>
      <GalleryCell state="多选 / 自定义答案行">
        <ChoiceGroup
          options={MULTI_OPTIONS}
          value={multi}
          onChange={setMulti}
          multiple
          custom={{
            value: custom,
            placeholder: "输入你的答案",
            label: "自定义答案",
            onChange: setCustom,
          }}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <ChoiceGroup options={SINGLE_OPTIONS} value={["b"]} onChange={() => {}} disabled />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "选项组：单选或多选的选项行，可带推荐徽标与自定义答案" };

/**
 * ChoiceGroup 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = ChoiceDemo;
