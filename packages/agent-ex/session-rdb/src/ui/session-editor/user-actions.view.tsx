// 消息动作的展示面：一个动作（编辑或重试）画成按钮 + 确认框；失败与提示走顶部横幅（`Toast`），不占消息行。
//
// 动作与 wire 归 `SessionEditorFace`（`SessionEditorStore`），在途 / 失败 / 提示的状态转移走共享的
// `useActionFeedback`（与会话管理页同一条路），组件里不再各存一份。
import { Button, IconButton, Modal, Row, Toast, Tooltip } from "@morlay/zephyr-ui";
import { Pencil, RefreshCw, TriangleAlert } from "lucide-react";
import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import { useActionFeedback } from "../shared/action-feedback.ts";
import type { SessionEditorTranslate } from "./locales.ts";
import type { MessageAnchor, SessionEditorFace } from "./session-editor.face.ts";

/** 一个动作的两种形态：编辑（撤回并回填）与重试（撤回并重放）。 */
export type UserActionMode = "edit" | "retry";

/** 这一行真正用的那几格动作面（其余席位由座位注入）。 */
export type UserActionsFace = Pick<
  SessionEditorFace,
  "recall" | "retry" | "lastFailure" | "lastNotice"
>;

export interface UserMessageActionProps {
  readonly messageId: string;
  readonly face: UserActionsFace;
  readonly mode: UserActionMode;
  /** 动作的文案：字典归本包（`locales.ts`），渲染面不写中文。 */
  readonly t: SessionEditorTranslate;
}

// 动作的图标与文案键（两态只差这两组字面量）。
function lookOf(mode: UserActionMode): {
  readonly icon: ReactNode;
  readonly button: "edit" | "retry";
  readonly title: "edit.title" | "retry.title";
  readonly description: "edit.description" | "retry.description";
  readonly confirm: "edit.confirm" | "retry.confirm";
} {
  return mode === "edit"
    ? {
        icon: <Pencil size={16} strokeWidth={1.5} aria-hidden="true" />,
        button: "edit",
        title: "edit.title",
        description: "edit.description",
        confirm: "edit.confirm",
      }
    : {
        icon: <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />,
        button: "retry",
        title: "retry.title",
        description: "retry.description",
        confirm: "retry.confirm",
      };
}

/**
 * 用户消息的一个动作：编辑（撤回并回填）或重试（撤回并重放）。
 * @param props - 消息身份、动作面、动作形态与文案座。
 * @returns 一个动作按钮 + 确认框 + 失败 / 提示。
 */
export function UserMessageAction({ messageId, face, mode, t }: UserMessageActionProps): ReactNode {
  const [confirming, setConfirming] = useState(false);
  // 失败文案由调用方给：域码 + 服务端那句（它带诊断：目标是哪种事件、附近有哪些事件）；空就是通用失败。
  const describeFailure = useCallback(
    (error: unknown): string => {
      const reason = error instanceof Error ? error.message : String(error);
      return reason === "" ? t("action.failed") : t("action.failedWith", { reason });
    },
    [t],
  );
  const feedback = useActionFeedback(describeFailure);
  const anchor: MessageAnchor = { messageId };
  const look = lookOf(mode);
  // 失败优先：失败与"生效但还要补一句"的提示共用一条顶部横幅。
  const toastText = feedback.failure ?? feedback.notice;

  const close = (): void => {
    if (feedback.busy) return;
    setConfirming(false);
  };

  const confirm = (): void => {
    feedback.run(
      (async () => {
        const applied = mode === "edit" ? await face.recall(anchor) : await face.retry(anchor);
        if (!applied) {
          const failed = face.lastFailure();
          throw new Error(
            failed === undefined
              ? ""
              : failed.code + (failed.message === "" ? "" : ": " + failed.message),
          );
        }
        // 动作生效但还要补一句话（今天只有「附件没能回填输入框」）：与失败分两条通道，语义不混。
        const notice = face.lastNotice();
        if (notice !== undefined) feedback.notify(notice);
      })(),
      { onSettled: () => setConfirming(false) },
    );
  };

  return (
    <>
      <Tooltip label={t(look.button)} side="bottom">
        <IconButton
          label={t(look.button)}
          disabled={feedback.busy}
          onClick={() => setConfirming(true)}
        >
          {look.icon}
        </IconButton>
      </Tooltip>
      {!confirming ? null : (
        <Modal
          open
          onClose={close}
          title={t(look.title)}
          closeLabel={t("cancel")}
          description={t(look.description)}
          footer={
            <Row gap={8} justify="end">
              <Button variant="outline" disabled={feedback.busy} onClick={close}>
                {t("cancel")}
              </Button>
              <Button
                variant="primary"
                disabled={feedback.busy}
                aria-busy={feedback.busy}
                onClick={confirm}
              >
                {t(look.confirm)}
              </Button>
            </Row>
          }
        />
      )}
      {toastText === null ? null : (
        // 失败文案可能带码与诊断，给长一点的保持时长；每次提示换 key 重启计时。
        <Toast
          key={feedback.seq}
          text={toastText}
          icon={<TriangleAlert size={16} strokeWidth={1.5} aria-hidden="true" />}
          holdMs={feedback.failure === null ? undefined : 6000}
          onDone={feedback.dismiss}
        />
      )}
    </>
  );
}
