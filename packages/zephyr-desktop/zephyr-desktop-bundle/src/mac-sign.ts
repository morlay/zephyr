// macOS 产物的 ad-hoc 签名：**打包的最后一步**，因为 UNNotification 只认完整的 app 签名。
//
// 为什么必须做：Electron 42+ 的 macOS 通知走 UNNotification API，要求应用被 code-sign。
// electron-builder 产出的 .app 只有可执行文件上的 linker 签名（`flags=0x20002(adhoc,linker-signed)`，
// Info.plist 未绑定），UNNotification 不接受——通知会静默失败（`Notification` 的 `failed` 事件，
// UNErrorDomain 1）。这台机器没有签名证书，所以用完整 ad-hoc 签名（`codesign --sign -`）顶上：
// 足够让系统认这个 app 并同意请求通知授权。
//
// 顺序：必须在 `Resources/runtime` 装完之后签（签后再往 bundle 里写文件会破坏封签）；
// 安装用 `ditto`（`packager.ts` 的 `install`），原样搬签名，复制不会让它失效。

/** 一条命令（`execFile` 的 command + args）。 */
export interface SignCommand {
  readonly command: string;
  readonly args: readonly string[];
}

/**
 * macOS 产物的完整 ad-hoc 签名命令（非 macOS 不签）。
 * @param appDir - 产出的 `.app` 目录。
 * @param platform - 平台（注入以便测三个平台）。
 * @returns 命令，或 `undefined`。
 */
export function adHocSignCommandOf(
  appDir: string,
  platform: NodeJS.Platform,
): SignCommand | undefined {
  if (platform !== "darwin") return undefined;
  return { command: "codesign", args: ["--force", "--deep", "--sign", "-", appDir] };
}
