// 判据：右栏会话 tab 的地址形态 `session://<id>` 编解码往返；异协议、空 id、带路径分隔符的地址都不是会话地址；
// body 座位占 `sidebar.right.pane.tab` 的 `session` 格（key = tab 定义 id）。
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { seatDeclarationOf } from "@morlay/zephyr-ui/contract";
import { SidebarRightPaneTabSlot } from "@morlay/zephyr-ui/ui";
import { SessionId } from "@morlay/dsh-session/endpoint";
import {
  parseSessionAddress,
  sessionAddressOf,
  SESSION_ADDRESS_PREFIX,
  SESSION_TAB_ID,
  SessionSideTabBodySeat,
} from "../conversation/session-side-tab.tsx";

describe("右栏会话 tab 的资源地址与 body 座位", () => {
  test("`session://<id>` 编解码往返（id 里有特殊字符也还原）", () => {
    expect(sessionAddressOf("s-1"), "地址形态").toBe("session://s-1");
    expect(parseSessionAddress("session://s-1"), "解回同一个会话 id").toEqual(SessionId("s-1"));
    expect(parseSessionAddress(sessionAddressOf("a/b?c")), "编码后的 id 往返一致").toEqual(
      SessionId("a/b?c"),
    );
    expect(SESSION_ADDRESS_PREFIX, "前缀与 tab 定义的 patterns 同源").toBe("session://");
  });

  test("异协议 / 空 id / 带未编码分隔符 / 非法百分号编码：都不是会话地址", () => {
    expect(parseSessionAddress("dsh-resource://sidechat/session/s-1")).toBeUndefined();
    expect(parseSessionAddress("session://"), "空 id").toBeUndefined();
    expect(parseSessionAddress("session://a/b"), "带路径分隔符").toBeUndefined();
    expect(parseSessionAddress("session://a?b"), "带 query").toBeUndefined();
    expect(parseSessionAddress("session://%E0%A4%A"), "非法百分号编码").toBeUndefined();
  });

  test("body 座位占 `sidebar.right.pane.tab` 的 `session` 格（key = tab 定义 id）", () => {
    const declaration = seatDeclarationOf(SessionSideTabBodySeat);
    expect(declaration?.position, "位置是 sidebar.right.pane.tab").toBe(SidebarRightPaneTabSlot);
    expect(declaration?.entry?.entry, "格是 tab 定义的 id").toBe("session");
    expect(SESSION_TAB_ID, "tab 定义 id 与 body 座位的格同一个").toBe("session");
  });
});
