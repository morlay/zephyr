// `remote.workspaceFiles` 的宿主面：真 `FsSandbox` + 真沙箱策略，读/列都走真文件系统。
//
// 判据：`workspaceFiles/list` 列出临时目录里的真文件名；`workspaceFiles/read` 读回真内容。
// 只假两件外部东西：会话存储（给一条 header.cwd 指向临时目录的会话）与 AppEnv（路径指向临时目录）。
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FsSandbox, SandboxPolicyDefault } from "@morlay/dsh-sandbox";
import { sessionDataBindingOf } from "@morlay/dsh-session";
import { SessionData, Sessions, SessionId } from "@morlay/dsh-session/contract";
// 上游 0.2.3 把「造会话」拆成数据面三步（`SessionData` → `Session.fromData` → `enter` / `announce`）：
// `sessions.create()` / `prepare()` 那个便捷入口没了。
import { buildSessionHeader, checkSessionLog, SessionLogOffset } from "@deepseek-ai/dsh-session";
import { ArraySessionData } from "@deepseek-ai/dsh-session-data";
import { Session } from "@deepseek-ai/dsh-session-store";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { SessionPersistenceDefault } from "@morlay/dsh-session-persistence";
import { configure, provide, bootstrapApplication } from "@morlay/zephyr";
import { RemoteHandlers, provideApiGateway, provideRemoteGroups } from "@morlay/zephyr-app";
import { provideTypert } from "@morlay/zephyr-app";
import { AppEnv } from "@morlay/zephyr-app";
import { createTestingAppEnv } from "@morlay/zephyr-app/testing";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { WorkspaceFilesDefault } from "../workspace-files.service.ts";
import { WorkspaceFilesEndpointRow } from "../server/workspace-files.endpoint.ts";
import { at } from "./support/wire.ts";

const SESSION = "s1";

/** `AppEnv` 替身：路径全部指向本用例的临时目录（持久化落在这里）。 */
/** wire 回的 `RemoteResult`：按判别式收窄，不靠断言。 */
/** 一层普通对象（`in` 与下标读取的前提）。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * wire 结果是**裸值**（与上游 `@Remote` 同协议）；这里只做"是不是对象"的收窄。
 * @param value - 端点返回值。
 * @returns 对象形态的结果，或 `undefined`。
 */
function okValueOf(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}

/** 起真文件系统栈 + `workspaceFiles` 行；返回 handler 表与临时根。 */
async function boot(): Promise<{ handlers: RemoteHandlers; root: string }> {
  const root = await mkdtemp(join(tmpdir(), "dsh-workspace-files-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "a.txt"), "第一行\n第二行\n", "utf8");
  await writeFile(join(root, "b.md"), "# b\n", "utf8");
  const app = await bootstrapApplication({
    providers: [
      // 数据面与会话存储同一份清单（`SessionDataDefault`），**第一条**：上游 `SessionProjectionRegistry` 的
      // `inject` 里就有 `sessionData`（`fromCordis` 按装配期 store 判），而它的行可能被别的行按
      // `sessionProjections` 依赖提到前面——排在清单最前才保证 `sessionData` 先发布。
      ...provideSession(),
      ...provideTypert(),
      // `typertGateway` 的实现是上游 `api/gateway` 的 `TypertGatewayService`（我们不再自己写）。
      ...provideApiGateway(),

      { provide: AppEnv, useValue: createTestingAppEnv({ root: root }) },
      SessionPersistenceDefault,
      ...provide([SandboxPolicyDefault])(
        configure(SandboxPolicyDefault, { mode: "workspace-write", workspaceRoot: root }),
      ),
      FsSandbox,
      // 真会话存储：会话的 header.cwd 指向这次用例的目录，作用域解析把它当 workspace 根。
      ...provideSessionProjection(),
      // 两行：适配行装上游 `WorkspaceFiles`，端点行继承契约把它注册到 wire 上。
      WorkspaceFilesDefault,
      WorkspaceFilesEndpointRow,
      ...provideRemoteGroups(),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  // 一条真会话：header.cwd 就是这次用例的临时根（`enter` + `announce` 才进表）。
  const sessions = app.get(Sessions);
  const header = buildSessionHeader(SessionId(SESSION), { cwd: root });
  const log = checkSessionLog(header.id, header, [], SessionLogOffset(0), "detached");
  // 数据绑装配里那一份 `sessionData`（上游 0.2.3-alpha.4 起数据的第二参）：投影折叠读它的 State Map。
  const session = Session.fromData(
    new ArraySessionData(log, sessionDataBindingOf(app.get(SessionData))),
    { mode: "create" },
  );
  sessions.enter(session);
  sessions.announce(session);
  return { handlers: app.get(RemoteHandlers), root };
}

describe("workspaceFiles 的宿主面", { timeout: 30_000 }, () => {
  test("list 列出临时目录里的真文件名", async () => {
    const { handlers, root } = await boot();
    // 上游 `list` 要的就是授权主机上的目录位置（`WorkspaceLocation`：绝对路径）；列 workspace 根就传绝对根路径，
    // 响应里的 `path` 是 workspace 相对路径（根即空串）。
    const value = okValueOf(
      // wire 的键名是端点契约的 `parameters` 声明（`workspaceFileScopeId` / `location`）：宿主侧
      // `registerRemoteGroup` 按它逐个取 `args[名字]`，改名前缀就是「每个实参都是 undefined」。
      await handlers.invoke("workspaceFiles/list", {
        workspaceFileScopeId: SESSION,
        location: { path: root },
      }),
    );
    expect(value, `list 失败：${JSON.stringify(value)}`).toBeDefined();
    const entries = value?.entries;
    const names = Array.isArray(entries)
      ? entries.map((entry) => String(at(entry, "name")))
      : undefined;
    expect(names?.toSorted((left, right) => left.localeCompare(right))).toEqual(["a.txt", "b.md"]);
    expect(Array.isArray(entries) && entries.every((entry) => at(entry, "type") === "file")).toBe(
      true,
    );
    expect(value?.path).toEqual("");
    expect(root).not.toEqual("");
  });

  test("read 读回文件真内容（带行窗口）", async () => {
    const { handlers, root } = await boot();
    const value = okValueOf(
      // 单文件操作要的是主机上的**绝对**路径（`WorkspaceLocation.path`）。
      await handlers.invoke("workspaceFiles/read", {
        workspaceFileScopeId: SESSION,
        location: { path: join(root, "a.txt") },
        range: {},
      }),
    );
    expect(value, `read 失败：${JSON.stringify(value)}`).toBeDefined();
    // 页是按行拼的（不含文件末尾那个换行，与上游 `cutPage` 一致）。
    expect(value?.text).toEqual("第一行\n第二行");
    expect(value?.eof).toBe(true);
  });
});
