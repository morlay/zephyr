// TimeoutPolicy（工具/策略实现行）。
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import * as TimeoutPolicyPlugin from "@deepseek-ai/dsh-tool-call-timeout-policy";
import { Tools } from "@morlay/dsh-agent/contract";

@Injectable()
export class TimeoutPolicy extends fromCordis(TimeoutPolicyPlugin, { deps: { tools: Tools } }) {}
