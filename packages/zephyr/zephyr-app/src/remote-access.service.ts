import RemoteAccessPlugin from "@deepseek-ai/dsh-api-remote-access";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteAccess } from "@morlay/zephyr-app/contract";

@Injectable()
export class RemoteAccessDefault extends fromCordis(RemoteAccess, RemoteAccessPlugin) {}
