// 步骤条：一列步骤（序号 / 标题 / 说明 / 连接线）+ 当前步的面板 + 上一步 / 下一步。
// 当前步、可达性与 roving tabindex 由 `@ui-sdk/react/stepper` 绑定（每步的状态挂在每个 part 的
// `data-complete` / `data-current` / `data-upcoming` 上，面板只渲染当前步）。
// 视觉在 `Stepper.css.ts`（slotsRecipe 的 `orientation` / `status` / `disabled` 变体吃 ui-sdk `stepper` 的 part state）。

import type { ReactNode } from "react";
import {
  Stepper as UiStepper,
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperList,
  StepperNext,
  StepperPanel,
  StepperPrevious,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from "@ui-sdk/react/stepper";
import { classes } from "../classes.ts";
import { stepperActionsStyle, stepperCopyStyle, stepperRecipe } from "./Stepper.css.ts";

/** 一步。 */
export interface StepperStep {
  /** 这一步的稳定值（与面板配对）。 */
  value: string;
  /** 步骤名（本地化，由渲染点给）。 */
  title: string;
  /** 步骤说明（可省）。 */
  description?: string | undefined;
  /** 这一步是否点不动。 */
  disabled?: boolean | undefined;
  /** 这一步的面板内容。 */
  content: ReactNode;
}

export interface StepperProps {
  /** 步骤条的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 按顺序排的步骤。 */
  steps: readonly StepperStep[];
  /** 当前步的值；`null` 表示第一步。控件完全受控。 */
  value: string | null;
  /** 请求的下一步。 */
  onValueChange: (next: string | null) => void;
  /** 只能按顺序走（缺省任意步都能点）。 */
  linear?: boolean;
  /** 横排 / 竖排；缺省横排。 */
  orientation?: "horizontal" | "vertical";
  /** 「上一步」按钮的文案（本地化，由渲染点给）。 */
  previousLabel: string;
  /** 「下一步」按钮的文案（本地化，由渲染点给）。 */
  nextLabel: string;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个步骤条。
 * @param props - 步骤清单、当前步、回调与两个按钮的文案。
 * @returns 步骤清单、当前步的面板与上一步 / 下一步。
 */
export function Stepper({
  label,
  steps,
  value,
  onValueChange,
  linear = false,
  orientation = "horizontal",
  previousLabel,
  nextLabel,
  className,
}: StepperProps): ReactNode {
  return (
    <UiStepper
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        onValueChange(next);
      }}
      linear={linear}
      orientation={orientation}
      data-role="stepper"
      className={(state) =>
        classes(stepperRecipe({ orientation: state.orientation }).root, className)
      }
    >
      <StepperList className={(state) => stepperRecipe({ orientation: state.orientation }).list}>
        {steps.map((step, index) => (
          <StepperItem
            key={step.value}
            value={step.value}
            disabled={step.disabled === true}
            data-role="stepper-item"
            data-value={step.value}
            className={stepperRecipe().item}
          >
            <StepperTrigger
              data-role="stepper-trigger"
              className={(state) =>
                stepperRecipe({ status: state.status, disabled: state.disabled }).trigger
              }
            >
              <StepperIndicator
                className={(state) => stepperRecipe({ status: state.status }).indicator}
              >
                {index + 1}
              </StepperIndicator>
              <span className={stepperCopyStyle}>
                <StepperTitle
                  render={<span />}
                  className={(state) =>
                    stepperRecipe({ status: state.status, disabled: state.disabled }).title
                  }
                >
                  {step.title}
                </StepperTitle>
                {step.description === undefined ? null : (
                  <StepperDescription render={<span />} className={stepperRecipe().description}>
                    {step.description}
                  </StepperDescription>
                )}
              </span>
            </StepperTrigger>
            <StepperSeparator
              className={(state) =>
                stepperRecipe({ orientation: state.orientation, status: state.status }).separator
              }
            />
          </StepperItem>
        ))}
      </StepperList>
      {steps.map((step) => (
        <StepperPanel
          key={step.value}
          value={step.value}
          data-role="stepper-panel"
          className={(state) => stepperRecipe({ orientation: state.orientation }).panel}
        >
          {step.content}
        </StepperPanel>
      ))}
      <div className={stepperActionsStyle}>
        <StepperPrevious
          data-role="stepper-previous"
          className={(state) => stepperRecipe({ disabled: state.disabled }).previous}
        >
          {previousLabel}
        </StepperPrevious>
        <StepperNext
          data-role="stepper-next"
          className={(state) => stepperRecipe({ disabled: state.disabled }).next}
        >
          {nextLabel}
        </StepperNext>
      </div>
    </UiStepper>
  );
}
