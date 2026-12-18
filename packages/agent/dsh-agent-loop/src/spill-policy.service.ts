// SpillPolicy（工具/策略实现行）。
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import * as SpillPolicyPlugin from "@deepseek-ai/dsh-spill-policy";
import { Tools } from "@morlay/dsh-agent/contract";

@Injectable()
export class SpillPolicy extends fromCordis(SpillPolicyPlugin, { deps: { tools: Tools } }) {}
