// 授权：上游 `AuthorizationService` 经 `fromCordis` 接管。
import { AuthorizationService } from "@deepseek-ai/dsh-authorization";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Authorization } from "@morlay/dsh-auth/contract";
import { Credentials } from "@morlay/zephyr-app";

@Injectable()
export class AuthorizationDefault extends fromCordis(Authorization, AuthorizationService, {
  deps: { credentials: Credentials },
}) {}
