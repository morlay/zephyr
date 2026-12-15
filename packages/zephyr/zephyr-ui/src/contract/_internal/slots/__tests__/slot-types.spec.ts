// 判据：位置是注入令牌（`inject(位置)` 即渲染面）、座位 owner 由位置约束、未声明位置渲不出来、字典键域。
// 反证都是 `@ts-expect-error`：错误一旦消失，它会报「未使用的 expect-error」。
import { expectTypeOf } from "vitest";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import type { ReactNode } from "react";
import {
  Seat,
  seatDeclarationOf,
  SlotSeat,
  slotMetaOf,
  slotSpecOf,
  scopeNameOf,
  type SlotRegistrar,
} from "../slot.ts";
import { LocaleDictionary, LocaleNamespace } from "../../locale.ts";
import { assertScopeTable, slotScopeOf } from "../scope.ts";

@LocaleNamespace({ ns: "sidebar" })
abstract class SidebarDictionary extends LocaleDictionary<"collapse"> {}
import type { RightbarOwnerProps, SidebarOwnerProps } from "./fixtures/layout.slots.ts";
import {
  demoScopes,
  DemoSessionScope,
  FrameSlot,
  frameSpecs,
  meta,
  RightbarSeat,
  RightbarSlot,
  SessionModeChipSlot,
  SidebarSlot,
} from "./fixtures/layout.slots.ts";

describe("插槽类型面", () => {
  test("位置是令牌，元数据从类上读", () => {
    expectTypeOf(slotMetaOf(SidebarSlot)?.key).toEqualTypeOf<string | undefined>();
    expectTypeOf<SidebarSlot>().not.toEqualTypeOf<RightbarSlot>();
  });

  test("spec 从元数据生成，作用域由装配给", () => {
    expect(slotMetaOf(SidebarSlot)).toEqual({ key: "sidebar", kind: "single" });
    expect(slotSpecOf(SidebarSlot)).toEqual({ kind: "single", scope: "root" });
    expect(slotSpecOf(SessionModeChipSlot, "session")).toEqual({
      kind: "single",
      scope: "session",
    });
    expect(frameSpecs).toEqual({
      sidebar: { kind: "single", scope: "root" },
      main: { kind: "keyed", scope: "root" },
      rightbar: { kind: "single", scope: "root" },
      "session.mode.chip": { kind: "single", scope: "session" },
    });
  });

  test("渲染面按位置的 owner 收 owner props", () => {
    function useSidebar(sidebar: SidebarSlot): ReactNode {
      return sidebar.render({ collapsed: false, width: 280, drawer: false });
    }
    function Wrong(sidebar: SidebarSlot): ReactNode {
      // @ts-expect-error 缺 width / drawer
      return sidebar.render({ collapsed: false });
    }
    expect(typeof useSidebar).toBe("function");
    expect(typeof Wrong).toBe("function");
  });

  test("两个位置不能互换", () => {
    function Wrong(sidebar: SidebarSlot, rightbar: RightbarSlot): ReactNode {
      // @ts-expect-error 右栏的渲染面收的是右栏的 owner props
      return rightbar.render({ collapsed: false, width: 280, drawer: false });
    }
    expect(typeof Wrong).toBe("function");
  });

  test("座位写错 owner 是编译期错误", () => {
    class WrongSeat extends SlotSeat<typeof SidebarSlot> {
      // @ts-expect-error 参数类型与位置的 owner 不一致
      override renderSeat(owner: RightbarOwnerProps): ReactNode {
        return owner.canShow ? null : null;
      }
    }
    expect(typeof WrongSeat).toBe("function");
  });

  test("座位绑错位置是编译期错误", () => {
    // @ts-expect-error 位置是右栏，座位实现的却是左栏
    @Seat(RightbarSlot)
    class WrongSeat extends SlotSeat<typeof SidebarSlot> {
      override renderSeat(props: SidebarOwnerProps): ReactNode {
        return props.width;
      }
    }
    expect(typeof WrongSeat).toBe("function");
  });

  test("座位继承位置即填进那个位置", () => {
    expect(typeof RightbarSeat).toBe("function");
    expect(typeof meta).toBe("function");
  });

  test("注册处按位置收组件", () => {
    function seat(registrar: SlotRegistrar): void {
      registrar.register(RightbarSlot, (props) => {
        expectTypeOf(props.canShow).toEqualTypeOf<boolean>();
        return null;
      });
    }
    expect(typeof seat).toBe("function");
  });

  test("字典的键域就是注册处给的字典类", () => {
    function seat(registrar: SlotRegistrar): void {
      registrar.register(
        SidebarSlot,
        (props) => {
          // @ts-expect-error 字典里只有 collapse
          props.t("other");
          return props.t("collapse");
        },
        { locale: SidebarDictionary },
      );
    }
    expect(typeof seat).toBe("function");
  });

  test("父座位按需注入子位置", () => {
    expectTypeOf<SidebarOwnerProps>().toHaveProperty("width");
    expectTypeOf<typeof FrameSlot>().not.toEqualTypeOf<typeof SidebarSlot>();
  });

  test("作用域是声明：适配器类带名字，装配读它装", () => {
    expect(slotScopeOf(DemoSessionScope)).toEqual({ name: "session" });
    expect(slotScopeOf(SidebarSlot)).toBeUndefined();
    expect(() => assertScopeTable(demoScopes)).not.toThrow();
    expect(() => assertScopeTable(new Map([[SidebarSlot, "session"]]))).toThrow();
  });

  test("座位绑定位置，位置绑定作用域", () => {
    expect(seatDeclarationOf(RightbarSeat)?.position).toBe(RightbarSlot);
    expect(scopeNameOf(demoScopes, SessionModeChipSlot)).toBe("session");
    expect(scopeNameOf(demoScopes, SidebarSlot)).toBe("root");
  });
});
