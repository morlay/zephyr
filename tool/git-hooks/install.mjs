// postinstall：把入库的 git hooks（`.githooks/`）接上（`core.hooksPath`）——提交前由 pre-commit 对暂存文件统一跑 oxfmt。
// 安装环境未必是 git 仓库（打包 / 部署闭包的 install）或没装 git：拿不到就跳过，不打断安装。
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/** 在仓库根跑一条 git 命令；失败返回 undefined（不抛）。 */
async function git(args) {
  try {
    const { stdout } = await run("git", args, { cwd: import.meta.dirname });
    return stdout.trim();
  } catch (error) {
    // 没有 git / 不在 git 仓库里：hook 是本地提交习惯，不是安装前提。
    void error;
    return undefined;
  }
}

if ((await git(["rev-parse", "--is-inside-work-tree"])) === "true") {
  await git(["config", "core.hooksPath", ".githooks"]);
}
