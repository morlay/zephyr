/**
 * 应用的 client 入口（vite 的 root = 本目录）。
 *
 * 只组合链：装配全在 `galleryClientProviders()`（框架链 + 陈列页座位）里。
 * 装配与挂载在框架的 `bootstrapClient` 里——入口归应用，能力归框架。
 */
import "@morlay/zephyr-ui/brand-font.css";
import "@morlay/zephyr-app/ui/base.css";
import { bootstrapClient } from "@morlay/zephyr-app/ui";
import { galleryClientProviders } from "./client.provide.ts";

await bootstrapClient({ providers: galleryClientProviders() });
