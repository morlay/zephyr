// 契约面**同一个出口**给出工具调用身份 `ToolCallId` 的类型与值（`isToolCallId` / `ToolCallId(字符串)`）。
//
// 钉住的东西：`_internal/tool-call-id.contract.ts` 自声明的值不会与生成物 `llm.brand.ts` 的上游品牌转出相撞
// （生成器把「`_internal/` 已自声明」的同名品牌名接管了，见 `brandTakeoversOf`）。相撞的两种表现都在编译期：
// 两份同名导出是 TS2308；值遮蔽类型后 `callId: ToolCallId` 是 TS2749——下面那条类型注解就是它的钉子。
// 运行期：品牌铸造是恒等的（`brandString` 只活在类型层），可判的只有载体类型。
import { describe, expect, test } from "vitest";
import { ToolCallId, isToolCallId } from "@morlay/dsh-agent/contract";

describe("契约面的 ToolCallId：类型与值同出一个出口", () => {
  test("铸造是恒等的：同一个字符串带品牌回来", () => {
    expect(ToolCallId("call-1")).toBe("call-1");
  });

  test("判据只判载体：字符串为真，其余为假", () => {
    expect(isToolCallId("call-1")).toBe(true);
    expect(isToolCallId(1)).toBe(false);
    expect(isToolCallId(undefined)).toBe(false);
  });

  test("同一个 import 能当类型与值两用（值遮蔽类型在这里就编不过）", () => {
    const id: ToolCallId = ToolCallId("call-2");
    expect(isToolCallId(id)).toBe(true);
  });
});
