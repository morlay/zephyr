// `sidechat` 的**宿主半**：对话域那一整份宿主面装起来之后，浏览器半调的
// `ctx.remote.sidechat.fork` / `archiveUnused` 在宿主侧真的有人认领。
//
// 为什么要有这条判据：客户端半（`ui/sidechat.provide.ts`）单独就能装，`$mount` 之后命名空间里有没有方法
// 取决于**宿主**那一行——缺行时的症状是真机上那句
// `TypeError: this.ctx.remote.sidechat.fork is not a function`（右栏 guide 的「旁支会话」入口）。
//
// 两件可观察的事实，外加一个反方向：
//   ① `sidechat` 这个名字由**上游实例**兑现（`ctx.get('sidechat')`），契约令牌 `Sidechat` 指向同一个对象
//      （装配末尾的 `adoptNamedServices` 按名字补的那一格）——「令牌能解析」本身不说明上游行被接上了，
//      所以还要有 ②；
//   ② 两个端点真的调到上游实现：拿一个不存在的会话去调，回来的是上游自己那句
//      `session "…" not found`，而不是「没人导出这个端点」（那就是宿主半没装的那一档）；
//   ③ 反方向：`without(SidechatHost)` 之后同一个调用落到 `invocation-unavailable`。
import { without, type App } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr-app/testing";
import { TypertGateway } from "@morlay/zephyr-app/contract";
import { Sidechat } from "../contract/sidechat.contract.ts";
import { provideConversationServer } from "../server/index.ts";
import { SidechatHost } from "../server/sidechat.endpoint.ts";
import { mountConversationHost } from "./support/host.ts";
import { peerOf } from "./support/peers.ts";

/** `sidechat` 组里浏览器半会调的两个方法（右栏那两个入口）。 */
const METHODS = ["fork", "archiveUnused"] as const;

/**
 * 一个值上哪些 `sidechat` 方法是可调用的。
 *
 * `ctx.get(name)` 的类型是 `unknown`：这里判一次「是对象」再按名字读，不写断言。
 * @param value - `ctx.get('sidechat')` 的读数。
 * @returns 可调用的方法名（按 `METHODS` 的顺序）。
 */
function callableMethodsOf(value: unknown): readonly string[] {
  if (typeof value !== "object" || value === null) return [];
  return METHODS.filter((method) => typeof Reflect.get(value, method) === "function");
}

/**
 * 调一次本组的端点，拿失败面（成功时 `undefined`）。
 * @param app - 装好的宿主。
 * @param method - `fork` / `archiveUnused`。
 * @returns 失败（异常 / `RemoteError`）时的那一条，成功时为 `undefined`。
 */
async function failureOfCall(app: App, method: (typeof METHODS)[number]): Promise<string> {
  // wire 上的载荷是 `{ request }`（契约上 `@RemoteMethod({ parameters: ["request"] })`）：
  // 会话身份故意给一个不存在的——能走到「会话不存在」就说明端点被认领、且调到了上游实现。
  const failure: unknown = await app
    .get(TypertGateway)
    .invoke({
      namespace: "sidechat",
      method,
      args: { request: { sessionId: "no-such-sidechat-source" } },
      peer: peerOf(app),
    })
    .then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
  return failure instanceof Error ? failure.message : String(failure);
}

describe("sidechat 的宿主半", { timeout: 180_000 }, () => {
  test("装完之后 `sidechat` 这个名字与契约令牌都由上游实例兑现", async ({ appEnv }) => {
    const host = await mountConversationHost(appEnv.values.dataDir);
    appEnv.onCleanup(() => host.dispose());

    // 两格判据（缺行时两格都是空）：
    //   ① `sidechat` 这个名字有人发布——上游 `Service` 构造里的 `super(ctx, 'sidechat')`；
    //   ② 契约令牌 `Sidechat` 被装配末尾的 `adoptNamedServices` 按名字补上（本仓没有为它专门写行）。
    // 两格的读数**不是同一个对象**：`ctx.get` 交回的是 traceable 代理，令牌表里是上游实例本身，所以
    // 判据落在「方法面」上，不落身份。也**不要**把上游实例直接交给 `expect`：它是 cordis 服务，读它
    // 上面任意属性（`expect` 先探 `asymmetricMatch`）就是 `cannot get property … without inject`。
    expect(callableMethodsOf(host.app.ctx.get("sidechat")), "`ctx.sidechat` 必须有人发布").toEqual([
      ...METHODS,
    ]);
    expect(callableMethodsOf(host.app.tryGet(Sidechat)), "`Sidechat` 令牌要由上游实例兑现").toEqual([
      ...METHODS,
    ]);
  });

  test("两个端点都调到上游实现（不是「没人认领」）", async ({ appEnv }) => {
    const host = await mountConversationHost(appEnv.values.dataDir);
    appEnv.onCleanup(() => host.dispose());

    for (const method of METHODS) {
      const message = await failureOfCall(host.app, method);
      // 反向：「没人认领」那一档是网关这句（第三段用例钉的就是它）。
      expect(message, `\`sidechat/${method}\` 不该停在「没人认领」这一档`).not.toContain(
        "no active Remote method exports this endpoint",
      );
      // 上游 `fork.ts` / `archive.ts` 对不存在的源会话回 `RemoteError('session/not-found', …)`：
      // 看到这句就等于「认领 → 分派 → 上游实现」整条链通了。
      expect(message, `\`sidechat/${method}\` 要走到上游的会话查询`).toContain(
        "session \"no-such-sidechat-source\" not found",
      );
    }
  });

  test("剔掉 `SidechatHost` 之后同一个调用没人认领", async ({ appEnv }) => {
    // 反方向：整份宿主面照装，只少这一行。`without` 对整个清单生效，所以不必重拼。
    const host = await mountConversationHost(appEnv.values.dataDir, "workspace-write", [
      ...provideConversationServer(without(SidechatHost)),
    ]);
    appEnv.onCleanup(() => host.dispose());

    expect(host.app.ctx.get("sidechat") === undefined, "缺行时这个名字不该有人兑现").toBe(true);
    const message = await failureOfCall(host.app, "fork");
    expect(message, "缺行时端点解析不到，网关回的就是这句").toContain(
      "no active Remote method exports this endpoint",
    );
  });
});
