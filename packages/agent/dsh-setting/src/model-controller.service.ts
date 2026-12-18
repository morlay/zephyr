// `modelController` 的**宿主行**：上游 `@deepseek-ai/dsh-api-settings-controller` 的 `ModelController`
// 经 `fromCordis(契约, 上游类)` 接管。模型选择器（`models/catalog`）读的就是这一面：各 provider 的
// 可用模型 + 当前默认模型。
//
// 为什么拆成两行：`models` 组的宿主实现必须 `extends ModelsEndpoint`（组名与方法元数据要走**原型链**，
// `registerRemoteGroup` 沿链收集），而 `fromCordis(...)` 也是继承——两者不能同时继承。于是
// 「装上游、发布 `modelController`」（这一行）与「接 wire」（`server/models.endpoint.ts`）各一行，
// 形态与 `@morlay/dsh-job` 的 `JobControllerRow` 相同。
//
// **依赖按名字交**：上游 `static inject = ['llm', 'agentDefaultModel']` 是 agent 域的两份面
// （`@morlay/dsh-agent` 的契约），本包不依赖那个包（不为一行适配加一条跨包依赖边）。它们在装配里按
// cordis 服务名注册（`llm` / `agentDefaultModel`），这里按名字取出来交进 `mount` 的 deps——与
// `@morlay/dsh-timeline` 的 `TimelineDefault` 同一手法，上游 `apply` 里 `ctx.llm.listProviders()` /
// `ctx.agentDefaultModel.currentSelection()` 读到的就是它们。
// 上游另外还按名字读 `settings` / `credentials`（`initializeDefaultModel` 判断有没有配 API key）：
// 本装配的配置面与凭证面注册的名字与上游一致，不需要交 deps。
import { ModelController as UpstreamModelController } from "@deepseek-ai/dsh-api-settings-controller";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { ModelController } from "@morlay/dsh-setting/contract";
/** `modelController`：上游模型目录与默认模型命令的宿主（`modelController` 这个服务名的唯一实现）。 */
@Injectable()
export class ModelControllerRow extends fromCordis(ModelController, UpstreamModelController) {
  /**
   * 装上游控制器，把它的两份依赖按名字交进去。
   *
   * 这两项走 `mount` 的第三参逃生口：**运行期才拿得到**（读行 ctx 的 store 按名取面，缺值时给会抛的占位面），
   * 而依赖表在类声明处求值、读不到 ctx（且本包不依赖 agent 域的令牌）——表里能表达的令牌一律进表。
   * @param ctx - 行 ctx。
   */
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      llm: faceNamed(ctx, "llm"),
      agentDefaultModel: faceNamed(ctx, "agentDefaultModel"),
    });
  }
}

/**
 * 按 cordis 服务名取一份面（上游 `static inject` 声明的那两个名字）。
 *
 * 缺了不抛：上游自己的语义是「`llm` 与 `agentDefaultModel` 不在就不注册 `models`」
 * （`SettingsController` 里 `ctx.plugin(ModelController)` 那一段），所以只装设置面的装配（`settings` /
 * `credentials` 两组）照常起得来。缺的那一份给 {@link absentFace}，真有人调 `models/*` 时点名缺什么。
 * @param ctx - 行 ctx。
 * @param name - 上游按名字读的服务名。
 * @returns 该服务的实例；本装配没有它时给一读就抛的占位面。
 */
function faceNamed(ctx: Context, name: string): unknown {
  return ctx.get(name, false) ?? absentFace(name);
}

/**
 * 缺依赖时的占位面：上游一读它的成员就抛一条指名道姓的错。
 *
 * 用占位而不是 `undefined`：上游读到 `undefined` 的症状是 `Cannot read properties of undefined
 * (reading 'listProviders')`，既不说缺什么、也不说该把哪一段排到前面。装配期不抛，是因为「只装设置
 * 面」的装配本来就不服务 `models/*`——那是常态，不是配置错。
 * @param name - 缺的那个服务名。
 * @returns 读任何成员都会抛的占位面。
 */
function absentFace(name: string): object {
  return new Proxy(
    {},
    {
      get() {
        throw new Error(
          `models：装配面没有 \`${name}\`——上游 ModelController 按名字读它（static inject 声明了 ` +
            "`llm` / `agentDefaultModel`）。要让模型选择器列出模型，把提供它的装配段排在 `provideSetting()` 之前。",
        );
      },
    },
  );
}
