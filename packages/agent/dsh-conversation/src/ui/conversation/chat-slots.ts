// 上游会话消息渲染（client 行）：`ui-chat` 注册消息、步骤、工具调用等节点的渲染器。
//
// inject 是 10 个名字：`slots` / `sessions` / `uiWorkspace` / `uiSession` / `uiConversation` / `locale` /
// `configForms` / `remote` / 「会话组」 / `sidebarRight`。本仓发布的服务令牌（`uiWorkspace`、`uiSession`、
// `uiConversation`、`sidebarRight`）与拖拽面 `fileDrag` 都由依赖表按上游名交出。
import * as UiChatPlugin from "@deepseek-ai/dsh-client-ui-chat/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { ClientConnection, RemoteClient } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { UiConversation } from "./conversation.token.ts";
import { SidebarRight } from "../ports.ts";
import { UiSession } from "../ui-session.token.ts";
import { UiWorkspace } from "@morlay/dsh-conversation/contract";
import { ConfigForms, FileDragClient, Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class ChatSlots extends fromCordis(UiChatPlugin, {
  deps: {
    slots: Slots,
    sessions: SessionController,
    uiWorkspace: UiWorkspace,
    uiSession: UiSession,
    uiConversation: UiConversation,
    locale: Locale,
    configForms: ConfigForms,
    remote: RemoteClient,
    sidebarRight: SidebarRight,
    connection: ClientConnection,
    fileDrag: FileDragClient,
  },
}) {}
