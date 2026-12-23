// 页面入口：引一个裸说明符——它走 vite 逐文件（当文件）还是走联邦地址，由树里的当文件名单决定。
import * as named from "@morlay/zephyr-app";
document.querySelector("#root")!.textContent = String(named !== undefined);
