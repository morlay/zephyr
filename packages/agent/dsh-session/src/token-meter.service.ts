import { SessionProjections } from "@morlay/dsh-session/contract";
import TokenMeterService from "@deepseek-ai/dsh-token-meter";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { TokenMeter } from "@morlay/dsh-session/contract";

@Injectable()
export class TokenMeterDefault extends fromCordis(TokenMeter, TokenMeterService, {
  deps: { sessionProjections: SessionProjections },
}) {}
