// Stepper 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Stepper, type StepperStep } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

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

export const meta = { description: "步骤条：一列步骤加当前步面板与上一步 / 下一步" };

/**
 * Stepper 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <StepperDemo />;
};
