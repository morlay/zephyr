// working-directory 域的局部闭环：真 `WorkingDirectoryService` + 真投影注册表 + 真本地 fs，
// 只把「会话」换成最小的会话形状（外部域对象，不是本包服务）。
//
// 断言落在两条契约语义上：`get` 读会话已提交的目录、没有记录时回落到部署默认；
// 部署默认必须是绝对路径（上游在构造期就拒绝相对路径，不留到第一次调用）。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * 造一条已入账的会话（上游把「造 + 进账」拆成三步之后的等价写法）。
 * @param sessions - 会话目录面。
 * @param id - 会话 id。
 * @param meta - 头信息（本 spec 只用 `cwd`）。
 * @returns 已入账的会话。
 */
function createSession(
  sessions: Sessions,
  id: SessionId,
  meta?: { readonly cwd?: string },
): Session {
  const header = buildSessionHeader(id, meta);
  const log = checkSessionLog(header.id, header, [], SessionLogOffset(0), "detached");
  const session = Session.fromData(new ArraySessionData(log), { mode: "create" });
  sessions.enter(session);
  sessions.announce(session);
  return session;
}
import { LocalFileSystem } from "@deepseek-ai/dsh-fs-local";
import { WorkingDirectoryService } from "@deepseek-ai/dsh-working-directory";
import { SystemPromptDefault } from "../index.ts";
import { SessionStoreDefault } from "@morlay/dsh-session";
import { provideSessionProjection } from "@morlay/dsh-session/server";
import { Fs } from "@morlay/dsh-fs/contract";
// 上游 0.2.3 把「造会话」拆成数据面三步（`SessionData` → `Session.fromData` → `enter` / `announce`），
// `sessions.create()` 那个便捷入口没了。
import { buildSessionHeader, checkSessionLog, SessionId, SessionLogOffset } from "@deepseek-ai/dsh-session";
import { ArraySessionData } from "@deepseek-ai/dsh-session-data";
import { Session } from "@deepseek-ai/dsh-session-store";
import { Sessions } from "@morlay/dsh-session/contract";
import { WorkingDirectory } from "../contract/index.ts";
import { WorkingDirectoryDefault } from "../index.ts";
import { provideWorkingDirectory } from "../server/index.ts";
import {
  bootstrapApplication,
  Injectable,
  type App,
  type Context,
  configure,
} from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";

/** 测试内的 fs：上游本地文件系统经 `fromCordis` 接管到本仓契约令牌。 */
@Injectable()
class LocalFs extends fromCordis(Fs, LocalFileSystem) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}

async function boot(): Promise<{ app: App; root: string }> {
  const root = await mkdtemp(join(tmpdir(), "dsh-working-directory-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const app = await bootstrapApplication({
    providers: [
      ...provideSessionProjection(),

      LocalFs,
      SystemPromptDefault,
      SessionStoreDefault,
      ...provideWorkingDirectory(configure(WorkingDirectoryDefault, { defaultDirectory: root })),
    ],
    timeoutMs: 10_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return { app, root };
}

describe("working-directory 域", () => {
  test("`provideWorkingDirectory` 装的是上游实现，契约令牌能解析", async () => {
    const { app } = await boot();
    // Service 类的适配行由上游实例自己兑现令牌（`fromCordis` 只做接管与转发）。
    expect(app.get(WorkingDirectory)).toBeInstanceOf(WorkingDirectoryService);
  });

  test("`get` 读会话已提交的目录；没有记录时回落到部署默认", async () => {
    const { app, root } = await boot();
    const workingDirectory = app.get(WorkingDirectory);

    const store = app.get(Sessions);
    const project = join(root, "project");
    // 会话身份由存储铸出（不需要造 `Session` 形状）：`meta.cwd` 就是「已提交的目录」。
    expect(workingDirectory.get(createSession(store, SessionId("project"), { cwd: project }))).toBe(project);
    expect(workingDirectory.get(createSession(store, SessionId("default")))).toBe(root);
  });

  test("部署默认必须是绝对路径：相对路径在装配期就失败", async () => {
    await expect(
      bootstrapApplication({
        providers: [
          ...provideSessionProjection(),

          LocalFs,
          SystemPromptDefault,
          ...provideWorkingDirectory(
            configure(WorkingDirectoryDefault, { defaultDirectory: "relative/dir" }),
          ),
        ],
        timeoutMs: 10_000,
      }),
    ).rejects.toThrow(/defaultDirectory must be absolute/);
  });
});
