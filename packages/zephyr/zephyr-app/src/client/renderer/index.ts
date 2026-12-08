export * from "./slots.contract.ts";
// `SlotLedger` / `SlotScopes` 在契约面：适配面的契约与上游投影分开住（框架层红线④）。
export { SlotLedger, SlotScopes } from "@morlay/zephyr-app/contract";
export * from "./slots.service.ts";
export * from "./slots.provide.ts";
export * from "./root-standard-fallback.ts";
export * from "./slot.decorator.ts";
export * from "./ui-renderer.service.ts";
export * from "./provide.ts";
