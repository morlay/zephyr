import { Llm } from "@morlay/dsh-agent/contract";
import { Sessions } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { Tools } from "@morlay/dsh-agent/contract";
import * as SessionCheckpointPolicyPlugin from "@deepseek-ai/dsh-session-checkpoint-policy";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

@Injectable()
export class SessionCheckpointPolicy extends fromCordis(SessionCheckpointPolicyPlugin, {
  deps: { llm: Llm, sessionPersistence: SessionPersistence, sessions: Sessions, tools: Tools },
}) {}
