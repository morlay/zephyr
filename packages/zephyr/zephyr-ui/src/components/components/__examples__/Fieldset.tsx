// Fieldset 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { ChoiceGroup, Fieldset, Input } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";
import { blockStyle } from "./shared.css.ts";

const MULTI_OPTIONS = [
  { value: "x", label: "勾选 X" },
  { value: "y", label: "勾选 Y" },
] as const;

function FieldsetDemo(): ReactNode {
  const [multi, setMulti] = useState<readonly string[]>(["x"]);
  const [value, setValue] = useState("");
  return (
    <GalleryDemo
      name="Fieldset"
      note="fieldset + legend 语义；题头到控件的间距只由它的 gap 给"
      states={["带 legend", "无 legend"]}
    >
      <GalleryCell state="带 legend + 选项组">
        <Fieldset legend="选择一个模式" className={blockStyle}>
          <ChoiceGroup options={MULTI_OPTIONS} value={multi} onChange={setMulti} multiple />
        </Fieldset>
      </GalleryCell>
      <GalleryCell state="无 legend + 输入框">
        <Fieldset className={blockStyle}>
          <Input
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
            }}
            placeholder="无题头的输入"
            aria-label="无题头输入"
          />
        </Fieldset>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "表单字段组：fieldset + legend 的语义与本包的间距" };

/**
 * Fieldset 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = FieldsetDemo;
