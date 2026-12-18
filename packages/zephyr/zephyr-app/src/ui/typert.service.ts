// Typert 契约的 client 半：上游 `dsh-typert-registry/client` 提供 `typert` 服务（gateway 的 client 半读它）。
import * as TypertClientPlugin from "@deepseek-ai/dsh-typert-registry/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Typert } from "@morlay/zephyr-app/contract";

@Injectable()
export class ClientTypertDefault extends fromCordis(Typert, TypertClientPlugin, {
  // 空表：本行没有要替换的依赖，交一份空 deps（与原来手写 `{}` 同义——包代理、收上游发布的名字）。
  // 上游 `typert-registry` 自己 `ctx.inject` 等依赖，本行不接管。
  deps: {},
}) {}
