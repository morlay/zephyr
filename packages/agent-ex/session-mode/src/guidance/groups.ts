// 工具声明的渲染：`interface ToolsSdk` 的成员块（常驻签名块与 `describe_tool({ group })` 共用）。
// 组由上游 `guidance.section` 推导（见 `./tool-groups.ts`），这份文件只管渲染，不拥有分组事实。

// 工具成员在 d.ts 里的最小形状：调用签名 + 可选的一行说明。
export interface ToolSignature {
  readonly name: string;
  readonly args: string;
  readonly output: string;
  readonly doc?: string;
}

// 成员容器的名字：PTC 骨架与组签名都写它，模型看到的才是同一个 `tools`。
export const TOOLS_SDK_INTERFACE = "ToolsSdk";

// 工具名 → `tools` 上的成员键：合法标识符裸写，其余（MCP 的 `-`）加引号。
export function renderToolKey(name: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(name) ? name : JSON.stringify(name);
}

// 一组成员的调用签名块：键能裸写就裸写，不能的加引号（`tools["名字"](args)` 同样成立）。
export function renderToolsDeclaration(signatures: readonly ToolSignature[]): string {
  // 成员按工具名 A-Z 排：输出不随注册顺序变（签名块与 `describe_tool` 的同组文本因此稳定）。
  const ordered = [...signatures].toSorted((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );
  const members = ordered.flatMap((signature) => [
    ...(signature.doc === undefined ? [] : [`    /** ${signature.doc} */`]),
    `    ${renderToolKey(signature.name)}(args: ${signature.args}): Promise<${signature.output}>`,
  ]);
  return ["declare global {", `  interface ${TOOLS_SDK_INTERFACE} {`, ...members, "  }", "}"].join(
    "\n",
  );
}
