// `UserQuestionsEndpoint` 的**客户端形态**：只消费、不实现。
//
// 消费方调契约方法（`client.answer({ agent, callId, answer })`），不再拼 `"userQuestions/answer"`
// 这种 wire 名——名字的唯一 home 是契约上的 `@RemoteGroup` / `@RemoteMethod`。
//
// `remoteClientOf(契约)` 三件事：注册成 provider、给契约里声明的每个方法生成转发
// （`remote.invoke("<group>/<method>", { request })`，见 `zephyr-app` 的 `defineForwarder`）、装上
// `remote` / `transport` 两格注入。组名从契约继承，这里不写；方法体也不用写。
import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { UserQuestionsEndpoint } from "@morlay/dsh-permission/endpoint";

/** `userQuestions` 组的客户端契约实例。 */
export class UserQuestionsEndpointClient extends remoteClientOf(UserQuestionsEndpoint) {
  /**
   * `attachWait` 是**流**，而 `@RemoteClientDecorator()` 的转发只走 `remote.invoke`（unary，回一个 Promise），
   * 拿不到逐帧面——所以这里明确说不支持，而不是让自动生成的那条转发返回一个「看着像
   * `AsyncIterable` 的 Promise」。要开这条流走 `remote.$stream(...)`（上游 `$mount` 之后的
   * `remote.userQuestions.attachWait` 才是逐帧句柄）。
   * @returns 永不返回（这条客户端形态给不了流）。
   */
  override attachWait(): never {
    throw new Error(
      "userQuestions/attachWait 是流式：客户端的 unary 转发给不了逐帧面（用 remote.$stream）",
    );
  }

  /**
   * 与 `attachWait` 同一条理由：`watchTimeout` 是流，unary 转发给不了逐帧面。
   * @returns 永不返回。
   */
  override watchTimeout(): never {
    throw new Error(
      "userQuestions/watchTimeout 是流式：客户端的 unary 转发给不了逐帧面（用 remote.$stream）",
    );
  }
}
