// 渲染层：字段的标签 / 描述 / 错误文案，以及它们与控件（本包 `Input`）的关联。

import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Field } from "../Field.tsx";
import { Input } from "../Input.tsx";

describe("字段渲染层", () => {
  test("标签 + 描述 + 错误文案都画出来，控件拿到 aria-invalid 与 aria-describedby", async () => {
    const { container } = render(
      <Field label="模型" description="用于补全的模型" error="必填项">
        <Input aria-label="模型" />
      </Field>,
    );
    const field = container.querySelector("[data-role='field']");
    expect(field?.getAttribute("data-invalid")).toBe("");
    expect(screen.getByText("模型").tagName).toBe("LABEL");
    expect(screen.getByText("用于补全的模型").getAttribute("data-slot")).toBe("field-description");
    expect(screen.getByText("必填项").getAttribute("data-slot")).toBe("field-error");
    const input = screen.getByRole("textbox");
    await waitFor(() => {
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(input.getAttribute("aria-describedby") ?? "").toContain("description");
    });
  });

  test("没有错误时不标无效、不画错误位", () => {
    const { container } = render(
      <Field label="模型">
        <Input aria-label="模型" />
      </Field>,
    );
    expect(container.querySelector("[data-role='field']")?.hasAttribute("data-invalid")).toBe(
      false,
    );
    expect(container.querySelector("[data-slot='field-error']")).toBeNull();
    expect(container.querySelector("[data-slot='field-description']")).toBeNull();
  });

  test("disabled 传进控件", async () => {
    render(
      <Field label="模型" disabled>
        <Input aria-label="模型" />
      </Field>,
    );
    await waitFor(() => {
      expect(screen.getByRole("textbox").hasAttribute("disabled")).toBe(true);
    });
  });
});
