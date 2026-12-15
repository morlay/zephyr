// 「编辑 / 重试」两个动作：注册在**上游给独立插件的那一格** `conversation.chat.user-actions`。
//
// 这一格只交一条消息的**身份**（`UserActionOwnerProps.messageId`）——与上游 `client-ui-rewind` 的撤回动作
// 同一种说法。所以这里：不渲染消息内容、不换渲染、不碰样式；切点与「回撤后要写回什么」都由宿主从日志算，
// 连内容也由宿主交回来（`retracted`：编辑用它回填输入框，重试用它重放）。
import {
  Button,
  IconButton,
  IconEditOutlineRegular,
  IconRefreshOutlineRegular,
  Modal,
  Row,
  Tooltip,
} from "@morlay/zephyr-ui";
import type { InjectFace } from "@morlay/zephyr-ui/contract";
import { memo, useState } from "react";
import type { ReactNode } from "react";
import { Feedback } from "../shared/feedback.tsx";
import type { MessageAnchor, SessionEditorFace } from "./session-editor.face.ts";

/** 这一行真正读的那几格（其余席位由渲染器注入）。 */
type Props = { readonly messageId: string } & InjectFace<
  Pick<SessionEditorFace, "recall" | "retry" | "lastFailure" | "lastNotice" | "editorT">
>;

/**
 * 用户消息的动作行：编辑（撤回并回填）与重试（撤回并重放）。
 * @param props - 消息身份与编辑动作面。
 * @returns 动作行（两个按钮 + 确认框 + 失败提示）。
 */
export const UserActionsView = memo(function UserActionsView({
  messageId,
  recall,
  retry,
  lastFailure,
  lastNotice,
  editorT,
}: Props): ReactNode {
  const [confirming, setConfirming] = useState<"edit" | "retry" | undefined>(undefined);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  // 动作**生效了**但还要补一句话（今天只有「附件没能回填输入框」）：与失败分两条通道，语义不混。
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [acting, setActing] = useState(false);
  const anchor: MessageAnchor = { messageId };

  const close = (): void => {
    if (acting) return;
    setConfirming(undefined);
  };

  const confirm = (mode: "edit" | "retry"): void => {
    setFailure(undefined);
    setNotice(undefined);
    setActing(true);
    void (async () => {
      try {
        const applied = mode === "edit" ? await recall(anchor) : await retry(anchor);
        if (!applied) {
          const failed = lastFailure();
          // 码 + 服务端那句（它带诊断：目标是哪种事件、附近有哪些事件）。失败必须可见。
          setFailure(
            failed === undefined
              ? ""
              : failed.code + (failed.message === "" ? "" : ": " + failed.message),
          );
        } else {
          setNotice(lastNotice());
        }
      } finally {
        setActing(false);
        setConfirming(undefined);
      }
    })();
  };

  return (
    <>
      <Row gap={2} align="center">
        <Tooltip label={editorT("edit")} side="bottom">
          <IconButton
            label={editorT("edit")}
            disabled={acting}
            onClick={() => {
              setConfirming("edit");
            }}
          >
            <IconEditOutlineRegular />
          </IconButton>
        </Tooltip>
        <Tooltip label={editorT("retry")} side="bottom">
          <IconButton
            label={editorT("retry")}
            disabled={acting}
            onClick={() => {
              setConfirming("retry");
            }}
          >
            <IconRefreshOutlineRegular />
          </IconButton>
        </Tooltip>
      </Row>
      {confirming === undefined ? null : (
        <Modal
          open
          onClose={close}
          title={editorT(confirming === "edit" ? "edit.title" : "retry.title")}
          closeLabel={editorT("cancel")}
          description={editorT(confirming === "edit" ? "edit.description" : "retry.description")}
          footer={
            <Row gap={8} justify="end">
              <Button variant="outline" disabled={acting} onClick={close}>
                {editorT("cancel")}
              </Button>
              <Button
                variant="primary"
                disabled={acting}
                aria-busy={acting}
                onClick={() => {
                  confirm(confirming);
                }}
              >
                {editorT(confirming === "edit" ? "edit.confirm" : "retry.confirm")}
              </Button>
            </Row>
          }
        />
      )}
      {failure === undefined ? null : (
        <Feedback
          tone="failure"
          source="action"
          text={
            failure === ""
              ? editorT("action.failed")
              : editorT("action.failedWith", { reason: failure })
          }
        />
      )}
      {notice === undefined ? null : <Feedback tone="notice" source="action" text={notice} />}
    </>
  );
});
