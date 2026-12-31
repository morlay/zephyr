// Modal 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Button, Modal, Row, Text } from "@morlay/zephyr-ui";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

function ModalDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  const [warningOpen, setWarningOpen] = useState(false);
  const close = (): void => {
    setOpen(false);
  };
  const closeWarning = (): void => {
    setWarningOpen(false);
  };
  return (
    <>
      <Button
        variant="primary"
        onClick={() => {
          setOpen(true);
        }}
      >
        打开模态框
      </Button>
      <Button
        variant="outline"
        tone="danger"
        onClick={() => {
          setWarningOpen(true);
        }}
      >
        打开 warning 模态框
      </Button>
      <Modal
        open={open}
        onClose={close}
        title="删除这个工作区？"
        closeLabel="关闭"
        description="删除后会话与文件都会移除，这个动作不能撤销。"
        footer={
          <Row gap={8} justify="end">
            <Button variant="ghost" onClick={close}>
              取消
            </Button>
            <Button variant="primary" tone="danger" onClick={close}>
              删除
            </Button>
          </Row>
        }
      >
        <Text size="md" tone="secondary">
          模态框正文：焦点陷阱、Escape 与遮罩点击都会走 onClose。
        </Text>
      </Modal>
      <Modal
        open={warningOpen}
        onClose={closeWarning}
        title="清空历史记录"
        tone="warning"
        closeLabel="关闭"
        footer={
          <Button variant="primary" onClick={closeWarning}>
            我知道了
          </Button>
        }
      />
    </>
  );
}

export const meta = { description: "模态框：居中的对话框，压在变暗的页面上" };

/**
 * Modal 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="Modal"
      note="点击打开：top layer 卡片 + 遮罩、焦点陷阱与归还"
      states={["closed（初始）", "open（点击打开）", "warning"]}
    >
      <GalleryCell state="普通档 / warning 档（可交互）">
        <ModalDemo />
      </GalleryCell>
    </GalleryDemo>
  );
};
