// 场景一：设置表单——Field / Input / Select / Switch / Checkbox / SegmentedControl / Button / Toast
// 搭成的一页「工作区设置」：改名、选模型、开自动保存、切字号档，保存与恢复默认都真走状态。
import { useState, type ReactNode } from "react";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Row,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  Toast,
  type SegmentedControlOption,
  type SelectOption,
} from "@morlay/zephyr-ui";

import { blockStyle } from "../gallery.css.ts";

const MODEL_OPTIONS: readonly SelectOption[] = [
  { value: "deepseek-chat", label: "deepseek-chat" },
  { value: "deepseek-reasoner", label: "deepseek-reasoner" },
  { value: "deepseek-vl", label: "deepseek-vl（未上线）", disabled: true },
];

type FontScale = "sm" | "md" | "lg";

const FONT_SCALE_OPTIONS: readonly SegmentedControlOption<FontScale>[] = [
  { value: "sm", label: "小" },
  { value: "md", label: "标准" },
  { value: "lg", label: "大" },
];

const DEFAULT_NAME = "默认工作区";
const DEFAULT_MODEL = "deepseek-chat";
const DEFAULT_SCALE: FontScale = "md";

/**
 * 设置表单场景。
 * @returns 一块表单卡片 + 保存后的横幅。
 */

/** 场景元数据：首页按 `order` 排序，`components` 是它引到的组件（首页据此画组件入口）。 */
export const meta = {
  order: 10,
  title: "设置表单",
  description:
    "Field 把标签 / 说明 / 错误挂到 Input 上，Select 与 SegmentedControl 选档，Switch / Checkbox 收开关，保存后 Toast 给回执。",
  components: [
    "Field",
    "Input",
    "Select",
    "SegmentedControl",
    "Switch",
    "Checkbox",
    "Button",
    "Toast",
  ],
} as const;

export function Scene(): ReactNode {
  const [name, setName] = useState(DEFAULT_NAME);
  const [model, setModel] = useState<string | null>(DEFAULT_MODEL);
  const [autoSave, setAutoSave] = useState(true);
  const [share, setShare] = useState(true);
  const [scale, setScale] = useState<FontScale>(DEFAULT_SCALE);
  const [toast, setToast] = useState<"saved" | "reset" | null>(null);
  const nameInvalid = name.trim() === "";
  const reset = (): void => {
    setName(DEFAULT_NAME);
    setModel(DEFAULT_MODEL);
    setAutoSave(true);
    setShare(true);
    setScale(DEFAULT_SCALE);
    setToast("reset");
  };
  return (
    <>
      <Stack gap={16} boxed pad="card" data-role="gallery-scene-settings">
        <Field
          label="工作区名称"
          description="展示在会话标题与通知里"
          error={nameInvalid ? "名称不能为空" : undefined}
          className={blockStyle}
        >
          <Input
            aria-label="工作区名称"
            value={name}
            aria-invalid={nameInvalid}
            onChange={(event) => {
              setName(event.currentTarget.value);
              setToast(null);
            }}
          />
        </Field>
        <Row gap={16} wrap align="center">
          <Text size="sm" tone="secondary">
            默认模型
          </Text>
          <Select
            label="默认模型"
            value={model}
            options={MODEL_OPTIONS}
            placeholder="选一个模型"
            onChange={(next) => {
              setModel(next);
              setToast(null);
            }}
          />
        </Row>
        <Row gap={16} wrap align="center">
          <Switch
            checked={autoSave}
            label="自动保存草稿"
            onChange={(next) => {
              setAutoSave(next);
              setToast(null);
            }}
          />
          <Checkbox
            checked={share}
            label="新会话继承这份设置"
            onChange={(next) => {
              setShare(next);
              setToast(null);
            }}
          />
        </Row>
        <Row gap={16} wrap align="center">
          <Text size="sm" tone="secondary">
            字号档
          </Text>
          <SegmentedControl
            label="字号档"
            value={scale}
            options={FONT_SCALE_OPTIONS}
            onChange={(next) => {
              setScale(next);
              setToast(null);
            }}
          />
        </Row>
        <Row gap={8} align="center">
          <Button
            variant="primary"
            disabled={nameInvalid}
            onClick={() => {
              setToast("saved");
            }}
          >
            保存设置
          </Button>
          <Button variant="ghost" onClick={reset}>
            恢复默认
          </Button>
          <span data-role="gallery-echo">
            {`${name === "" ? "（空）" : name} · ${model ?? "未选"} · ${autoSave ? "自动保存" : "手动保存"} · ${scale}`}
          </span>
        </Row>
      </Stack>
      {toast === null ? null : (
        <Toast
          text={toast === "saved" ? "设置已保存" : "已恢复默认"}
          tone="success"
          holdMs={1500}
          onDone={() => {
            setToast(null);
          }}
        />
      )}
    </>
  );
}
