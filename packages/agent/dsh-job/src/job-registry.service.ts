// 后台任务注册表：上游 `LocalJobRegistry` 经 `fromCordis` 接管。
import { LocalJobRegistry } from "@deepseek-ai/dsh-jobs-local";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Jobs } from "@morlay/dsh-job/contract";

@Injectable()
export class JobRegistryDefault extends fromCordis(Jobs, LocalJobRegistry) {}
