// **跨包转出链的解析**（`remote-claims.ts` 的 `buildUpstreamIndex` / `resolveUpstreamSpecifier`）。
//
// 历史形态：宿主行写 `ctx.typert.remotes.register(SESSION_CONTROLLER_REMOTE)`，而那个名字要经
// 「对话域 server → 会话域出口 → 会话域 `_internal`」两次转出才到上游产物。链断在哪一步，差集里
// 就多一条「有行但没装上」——而它其实是好的，所以判据不豁免、不硬编码，把解析做成纯函数。
//
// **那两处具名转出已经删了**（挂载归装载行、契约上的 `loadTypertRemote` 就是唯一来源），所以真实仓里
// 不再有这条链；解析器仍被端点认领差集用着（读契约上的内联 `import(...)`），这里用**合成样本**钉它的
// 行为。判据自身的用例在 `remote-claims.spec.ts`。
import { describe, expect, test } from "vitest";
import {
  buildUpstreamIndex,
  resolveUpstreamSpecifier,
  type UpstreamEntry,
  type UpstreamReexport,
} from "../remote-claims.ts";

/** `dsh-conversation` 与 `dsh-session` 的 exports 映射（`package.json` 里指向 `src/` 的那几档，取自真实清单）。 */
const ENTRIES: readonly UpstreamEntry[] = [
  { pkg: "@morlay/dsh-conversation", subpath: "./server", file: "src/server/index.ts" },
  { pkg: "@morlay/dsh-session", subpath: "./server", file: "src/server/index.ts" },
  { pkg: "@morlay/dsh-session", subpath: "./endpoint", file: "src/endpoint/index.ts" },
];

/**
 * 一条转出事实（合成样本；真实仓里这类具名转出已删，见文件头）。
 * @param pkg - 包名。
 * @param file - 包内相对文件。
 * @param exported - 对外名。
 * @param local - 来源模块里的名字。
 * @param spec - 来源说明符。
 * @returns 事实。
 */
function reexportOf(
  pkg: string,
  file: string,
  exported: string,
  local: string,
  spec: string,
): UpstreamReexport {
  return { pkg, file, exported, local, spec };
}

describe("跨包转出链：认领实参追到上游产物", () => {
  test("三跳全通：本地常量 → 上游说明符", () => {
    const index = buildUpstreamIndex({
      entries: ENTRIES,
      reexports: [
        // 第一跳：会话域的 endpoint 出口再转一次的入口
        reexportOf(
          "@morlay/dsh-session",
          "src/endpoint/index.ts",
          "SESSION_CONTROLLER_REMOTE",
          "SESSION_CONTROLLER_REMOTE",
          "./_internal/session-controller.remote.ts",
        ),
        // 第二跳：到上游产物（这里重命名了一次：`TYPERT_REMOTE` → `SESSION_CONTROLLER_REMOTE`）
        reexportOf(
          "@morlay/dsh-session",
          "src/endpoint/_internal/session-controller.remote.ts",
          "SESSION_CONTROLLER_REMOTE",
          "TYPERT_REMOTE",
          "@deepseek-ai/dsh-api-session-controller/remote",
        ),
      ],
    });
    expect(
      resolveUpstreamSpecifier(
        {
          pkg: "@morlay/dsh-session",
          file: "src/ui/session.endpoint.client.ts",
          local: "SESSION_CONTROLLER_REMOTE",
          specifier: "@morlay/dsh-session/endpoint",
        },
        index,
      ),
      "追到上游产物才是认领成立的依据",
    ).toBe("@deepseek-ai/dsh-api-session-controller/remote");
  });

  test("SessionControllerPlugin 那条链也通（fromCordis 的父类实参，另一种认领路径）", () => {
    const index = buildUpstreamIndex({
      entries: ENTRIES,
      reexports: [
        reexportOf(
          "@morlay/dsh-session",
          "src/server/index.ts",
          "SessionControllerPlugin",
          "default",
          "@deepseek-ai/dsh-api-session-controller",
        ),
      ],
    });
    expect(
      resolveUpstreamSpecifier(
        {
          pkg: "@morlay/dsh-conversation",
          file: "src/server/api-session.provide.ts",
          local: "SessionControllerPlugin",
          specifier: "@morlay/dsh-session/server",
        },
        index,
      ),
    ).toBe("@deepseek-ai/dsh-api-session-controller");
  });

  test("追不到就返回 undefined（不许猜、不许硬编码）", () => {
    const index = buildUpstreamIndex({ entries: ENTRIES, reexports: [] });
    expect(
      resolveUpstreamSpecifier(
        { pkg: "@morlay/dsh-conversation", file: "src/x.ts", local: "NOPE", specifier: "./y.ts" },
        index,
      ),
    ).toBeUndefined();
  });

  test("环状转出不会挂住（跳数有界）", () => {
    const index = buildUpstreamIndex({
      entries: ENTRIES,
      reexports: [
        reexportOf("@morlay/dsh-conversation", "src/server/a.ts", "X", "X", "./b.ts"),
        reexportOf("@morlay/dsh-conversation", "src/server/b.ts", "X", "X", "./a.ts"),
      ],
    });
    expect(
      resolveUpstreamSpecifier(
        {
          pkg: "@morlay/dsh-conversation",
          file: "src/server/a.ts",
          local: "X",
          specifier: "./b.ts",
        },
        index,
      ),
    ).toBeUndefined();
  });
});
