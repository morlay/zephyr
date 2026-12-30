// 场景四：数据与流程——Stepper / Progress / Meter / Timeline / Tag
// 搭成的一条「把工作区搬到新版本」的流程：每步有自己的进度与配额读数，底部是事件时间线。
import { useState, type ReactNode } from "react";
import {
  Meter,
  Progress,
  Row,
  Stack,
  Stepper,
  Tag,
  Text,
  Timeline,
  type StepperStep,
  type TimelineItemData,
} from "@morlay/zephyr-ui";

const HISTORY: readonly TimelineItemData[] = [
  {
    value: "collect",
    status: "complete",
    title: "收集工作区数据",
    time: "09:10",
    description: "共 1.2 GB / 48 个会话",
  },
  {
    value: "verify",
    status: "current",
    title: "校验并打包",
    time: "09:20",
    description: "正在校验 12 个附件",
  },
  { value: "publish", title: "发布到新版本", time: "09:40" },
];

/**
 * 数据与流程场景。
 * @returns 步骤条（每步一份进度 / 配额读数）与事件时间线。
 */

/** 场景元数据：首页按 `order` 排序，`components` 是它引到的组件（首页据此画组件入口）。 */
export const meta = {
  order: 40,
  title: "数据与流程",
  description:
    "Stepper 推进步骤，每步里放 Progress / Meter 的读数，Timeline 记事件：一屏看清流程型页面的搭法。",
  components: ["Stepper", "Progress", "Meter", "Timeline", "Tag"],
} as const;

export function Scene(): ReactNode {
  const [step, setStep] = useState<string | null>("verify");
  const steps: readonly StepperStep[] = [
    {
      value: "collect",
      title: "收集",
      description: "工作区数据",
      content: (
        <Stack gap={8}>
          <Progress value={100} label="收集进度" showValue />
          <Text size="sm" tone="secondary">
            1.2 GB / 48 个会话已经收齐。
          </Text>
        </Stack>
      ),
    },
    {
      value: "verify",
      title: "校验",
      description: "附件与配额",
      content: (
        <Stack gap={8}>
          <Progress value={40} label="校验进度" showValue />
          <Meter value={30} label="磁盘占用" showValue />
          <Meter value={60} min={0} max={200} label="配额（GB）" showValue />
        </Stack>
      ),
    },
    {
      value: "publish",
      title: "发布",
      description: "切到新版本",
      content: (
        <Stack gap={8}>
          <Progress value={null} label="正在准备环境" />
          <Text size="sm" tone="secondary">
            切版本时旧工作区只读，回滚只需一步。
          </Text>
        </Stack>
      ),
    },
  ];
  return (
    <Stack gap={16} boxed pad="card" data-role="gallery-scene-flow">
      <Row gap={8} align="center">
        <Text size="sm" weight="medium">
          迁移进度
        </Text>
        <Tag tone="info">{step ?? "未开始"}</Tag>
      </Row>
      <Stepper
        label="迁移流程"
        steps={steps}
        value={step}
        onValueChange={setStep}
        previousLabel="上一步"
        nextLabel="下一步"
      />
      <Stack gap={8}>
        <Text size="sm" weight="medium">
          事件记录
        </Text>
        <Timeline items={HISTORY} />
      </Stack>
    </Stack>
  );
}
