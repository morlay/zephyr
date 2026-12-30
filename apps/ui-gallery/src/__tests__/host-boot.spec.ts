// 判据：**真机宿主半清单装得起来**（`galleryProvidersOf()` 被 boot 过）。
//
// 判什么 / 不判什么：
// - **判**：清单能装配、每一行的 `onInit` 都跑完、web 真的 listen 过（端口 0 = 系统分配）、
//   卸载后端口真的关掉、能再装一次；
// - **不判**：端点行为（本 app 不装业务域，没有业务端点）。
import { connect } from "node:net";
import { mkdtemp, readdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { bootstrapApplication, Debugger as DebuggerToken, type App } from "@morlay/zephyr";
import { configureWebStartup, WebServer } from "@morlay/zephyr-app/testing";
import { galleryProvidersOf } from "../zephyr.provide.ts";

/**
 * 端口上还有人在听吗：连一次，看是不是被立刻拒掉。
 * @param port - 端口。
 * @returns 连上了就是 `true`。
 */
async function acceptsConnection(port: number): Promise<boolean> {
  return await new Promise<boolean>((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const settle = (open: boolean): void => {
      socket.destroy();
      resolve(open);
    };
    socket.once("connect", () => settle(true));
    socket.once("error", () => settle(false));
  });
}

/**
 * 装一次真机宿主半清单：独立临时数据根 + 系统分配端口，跑完所有 `onInit`，卸载后删目录。
 * @param label - 第几次（诊断用）。
 * @returns 装配后的行数、失败行与端口。
 */
async function bootOnce(label: string): Promise<{
  readonly rows: number;
  readonly failed: string[];
  readonly port: number;
}> {
  // macOS 上 `/var` 指向 `/private/var`：不归一的话断言路径会对不上（夹具同样处理）。
  const root = await realpath(await mkdtemp(join(tmpdir(), "ui-gallery-host-boot-")));
  const base = configureWebStartup({ port: 0 }).apply(
    galleryProvidersOf({
      dataDir: join(root, "data"),
      profileDir: root,
      defaultWorkingDirectory: root,
    }),
  );
  let app: App | undefined;
  try {
    app = await bootstrapApplication({ providers: base, timeoutMs: 120_000 });
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw new Error(
      `${label} 次装配失败：${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  const snapshot = app.get(DebuggerToken).diagnostics();
  const failed = snapshot.rows
    .filter((row) => row.state === "failed")
    .map((row) => `${row.name}：${row.reason ?? "(无原因)"}`);
  const server = app.tryGet(WebServer);
  const port = server?.port ?? 0;
  expect(await acceptsConnection(port), `${label} 次装配后端口必须真的在听`).toBe(true);
  await app.dispose();
  expect(await acceptsConnection(port), `${label} 次卸载后端口必须关掉`).toBe(false);
  const left = await readdir(root);
  await rm(root, { recursive: true, force: true });
  // 最小宿主（部署参数 + 框架链）自己没有往数据根写东西：卸载后目录必须是空的（非空 = 有行没登记到卸载链上）。
  expect(left, `卸载后残留：${left.join(", ")}`).toEqual([]);
  return { rows: snapshot.rows.length, failed, port };
}

describe("真机宿主半清单（galleryProvidersOf）", () => {
  test("装得起来：所有行 onInit 跑完、web 真的 listen 过、卸载干净", async () => {
    const first = await bootOnce("第 1");
    expect(first.failed, `装配失败的行：\n${first.failed.join("\n")}`).toEqual([]);
    // 最小宿主：部署参数 + 框架链（web → connection → api-groups → typert → remote-access →
    // api-gateway → remote-groups → mux → logger）。少于此说明有行被跳过。
    expect(first.rows).toBeGreaterThan(5);
  }, 180_000);

  test("装第二次也成功：第一次 dispose 真的撤销了它注册的一切", async () => {
    const second = await bootOnce("第 2");
    expect(second.failed, `装配失败的行：\n${second.failed.join("\n")}`).toEqual([]);
  }, 180_000);
});
