import TypertRegistryPlugin from "@deepseek-ai/dsh-typert-registry";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Typert } from "@morlay/zephyr-app/contract";

@Injectable()
export class TypertDefault extends fromCordis(Typert, TypertRegistryPlugin) {}
