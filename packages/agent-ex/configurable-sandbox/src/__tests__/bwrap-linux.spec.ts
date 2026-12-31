// Linux 真 bwrap 集成用例：验证挂载覆盖顺序与 `/dev` 设备规则在内核里真实生效。
//
// 非 Linux 或嵌套沙箱禁用 user namespace 时自动跳过，不破坏 macOS / 容器构建。
import { execFile } from "node:child_process";
import { access, constants, mkdir, mkdtemp, readlink, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import {
  compileRules,
  extendConfinedArgv,
  keepCallerPidNamespace,
  ruleSourceOf,
  type SkippedDialectEntry,
} from "@morlay/configurable-sandbox";

const execFileAsync = promisify(execFile);

async function probeBwrap(): Promise<boolean> {
  if (process.platform !== "linux") return false;
  try {
    await execFileAsync(
      "bwrap",
      [
        "--ro-bind",
        "/",
        "/",
        "--dev",
        "/dev",
        "--unshare-pid",
        "--proc",
        "/proc",
        "--die-with-parent",
        "--",
        "true",
      ],
      { timeout: 5_000 },
    );
    return true;
  } catch {
    return false;
  }
}

async function hasHostRwDevice(path: string): Promise<boolean> {
  try {
    await access(path, constants.R_OK | constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

const CAN_RUN_BWRAP = await probeBwrap();
const HAS_KVM = CAN_RUN_BWRAP && (await hasHostRwDevice("/dev/kvm"));
const HAS_DRI_RENDER = CAN_RUN_BWRAP && (await hasHostRwDevice("/dev/dri/renderD128"));

async function runInBwrap(
  workspace: string,
  accessRules: string[],
  command: string[],
  options: { hostPid?: boolean } = {},
): Promise<{
  status: number;
  stdout: string;
  stderr: string;
  skipped: SkippedDialectEntry[];
}> {
  const rawBaseArgv = [
    "bwrap",
    "--ro-bind",
    "/",
    "/",
    "--dev",
    "/dev",
    "--unshare-pid",
    "--proc",
    "/proc",
    "--die-with-parent",
    "--tmpfs",
    "/tmp",
    "--bind",
    workspace,
    workspace,
    "--",
    ...command,
  ];
  const baseArgv = options.hostPid === true ? keepCallerPidNamespace(rawBaseArgv) : rawBaseArgv;
  const skipped: SkippedDialectEntry[] = [];
  const extended = await extendConfinedArgv(
    baseArgv,
    compileRules(ruleSourceOf(accessRules, process.env), workspace),
    { onSkip: (entry) => skipped.push(entry) },
  );
  const [program, ...args] = extended;
  if (program === undefined) throw new Error("empty bwrap argv");
  try {
    const result = await execFileAsync(program, args, { encoding: "utf8", timeout: 10_000 });
    return {
      status: 0,
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim(),
      skipped,
    };
  } catch (error) {
    const code =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "number"
        ? error.code
        : 1;
    const stdout =
      typeof error === "object" &&
      error !== null &&
      "stdout" in error &&
      typeof error.stdout === "string"
        ? error.stdout
        : "";
    const stderr =
      typeof error === "object" &&
      error !== null &&
      "stderr" in error &&
      typeof error.stderr === "string"
        ? error.stderr
        : "";
    return {
      status: code,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
      skipped,
    };
  }
}

// 用 node 探针检查设备/文件在沙箱内的 O_RDONLY 与 O_RDWR 结果（不依赖 python）。
const NODE_OPEN_PROBE = `
const fs = require("node:fs");
const out = {};
for (const path of process.argv.slice(1)) {
  const item = {};
  for (const [label, flag] of [["ro", fs.constants.O_RDONLY], ["rw", fs.constants.O_RDWR]]) {
    try {
      const fd = fs.openSync(path, flag | fs.constants.O_NONBLOCK);
      fs.closeSync(fd);
      item[label] = "ok";
    } catch (error) {
      item[label] = error && typeof error === "object" && "code" in error ? error.code : String(error);
    }
  }
  out[path] = item;
}
process.stdout.write(JSON.stringify(out));
`;

function probePaths(paths: string[]): string[] {
  return [process.execPath, "-e", NODE_OPEN_PROBE, ...paths];
}

describe.runIf(CAN_RUN_BWRAP)("bwrap Linux 真内核行为", () => {
  test("后挂载覆盖先挂载：rw 根 + r- 子目录 + -- 文件与目录", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "sandbox-bwrap-ws-"));
    const root = await mkdtemp(join(tmpdir(), "sandbox-bwrap-root-"));
    onTestFinished(() =>
      Promise.all([
        rm(workspace, { recursive: true, force: true }),
        rm(root, { recursive: true, force: true }),
      ]).then(() => undefined),
    );
    await mkdir(join(root, "sub"), { recursive: true });
    await mkdir(join(root, "secret-dir"), { recursive: true });
    await writeFile(join(root, "sub", "ro.txt"), "readonly\n");
    await writeFile(join(root, "secret.txt"), "secret\n");
    await writeFile(join(root, "secret-dir", "hidden.txt"), "hidden\n");

    const result = await runInBwrap(
      workspace,
      [`rw ${root}`, `r- ${root}/sub`, `-- ${root}/secret.txt`, `-- ${root}/secret-dir`],
      [
        "sh",
        "-c",
        [
          `echo ok > ${root}/written.txt && echo root_rw=ok`,
          `(echo x > ${root}/sub/ro.txt 2>/dev/null && echo sub_rw=BAD || echo sub_ro=ok)`,
          `echo sub_read=$(cat ${root}/sub/ro.txt)`,
          `(cat ${root}/secret.txt >/dev/null 2>&1 && echo secret_file=BAD || echo secret_file=denied)`,
          `echo secret_dir_count=$(ls -A ${root}/secret-dir | wc -l)`,
        ].join("; "),
      ],
    );

    expect(result.status).toBe(0);
    expect(result.stdout.split("\n")).toEqual([
      "root_rw=ok",
      "sub_ro=ok",
      "sub_read=readonly",
      "secret_file=denied",
      "secret_dir_count=0",
    ]);
  });

  test("-- 掩蔽默认 /dev 节点（/dev/urandom 与 /dev/null），且不阻断其他文件掩蔽", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "sandbox-bwrap-ws-"));
    const secret = join(workspace, "secret.txt");
    onTestFinished(() => rm(workspace, { recursive: true, force: true }));
    await writeFile(secret, "top-secret\n");

    const result = await runInBwrap(
      workspace,
      ["-- /dev/urandom", "-- /dev/null", `-- ${secret}`],
      probePaths(["/dev/urandom", "/dev/null", secret]),
    );

    expect(result.status).toBe(0);
    expect(result.skipped).toEqual([]);
    expect(JSON.parse(result.stdout)).toEqual({
      "/dev/urandom": { ro: "EACCES", rw: "EACCES" },
      "/dev/null": { ro: "EACCES", rw: "EACCES" },
      [secret]: { ro: "EACCES", rw: "EACCES" },
    });
  });

  test("r- /dev/urandom 跳过并告警，不破坏默认 /dev/urandom 的只读打开", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "sandbox-bwrap-ws-"));
    onTestFinished(() => rm(workspace, { recursive: true, force: true }));

    const result = await runInBwrap(workspace, ["r- /dev/urandom"], probePaths(["/dev/urandom"]));

    expect(result.status).toBe(0);
    expect(result.skipped).toEqual([{ entry: "/dev/urandom", reason: "read-only-device" }]);
    expect(JSON.parse(result.stdout)).toEqual({
      "/dev/urandom": { ro: "ok", rw: "ok" },
    });
  });

  test("/dev/fd 与 /dev/stdin 进程符号链接跳过且不让 bwrap 崩溃", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "sandbox-bwrap-ws-"));
    onTestFinished(() => rm(workspace, { recursive: true, force: true }));

    const result = await runInBwrap(
      workspace,
      ["rw /dev/stdin", "r- /dev/fd", "-- /dev/stderr"],
      ["echo", "alive"],
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toBe("alive");
    expect(result.skipped).toEqual([
      { entry: "/dev/stdin", reason: "unsupported-type" },
      { entry: "/dev/fd", reason: "unsupported-type" },
      { entry: "/dev/stderr", reason: "unsupported-type" },
    ]);
  });

  test.runIf(HAS_KVM)(
    "/dev/kvm：rw 可读写打开，rw + -- 掩蔽为 EACCES，rw + r- 不授 rw",
    async () => {
      const workspace = await mkdtemp(join(tmpdir(), "sandbox-bwrap-ws-"));
      onTestFinished(() => rm(workspace, { recursive: true, force: true }));

      const baseline = await runInBwrap(workspace, [], probePaths(["/dev/kvm"]));
      expect(baseline.status).toBe(0);
      expect(JSON.parse(baseline.stdout)).toEqual({
        "/dev/kvm": { ro: "ENOENT", rw: "ENOENT" },
      });

      const granted = await runInBwrap(workspace, ["rw /dev/kvm"], probePaths(["/dev/kvm"]));
      expect(granted.status).toBe(0);
      expect(JSON.parse(granted.stdout)).toEqual({
        "/dev/kvm": { ro: "ok", rw: "ok" },
      });

      const denied = await runInBwrap(
        workspace,
        ["rw /dev/kvm", "-- /dev/kvm"],
        probePaths(["/dev/kvm"]),
      );
      expect(denied.status).toBe(0);
      expect(denied.skipped).toEqual([]);
      expect(JSON.parse(denied.stdout)).toEqual({
        "/dev/kvm": { ro: "EACCES", rw: "EACCES" },
      });

      const readOnly = await runInBwrap(
        workspace,
        ["rw /dev/kvm", "r- /dev/kvm"],
        probePaths(["/dev/kvm"]),
      );
      expect(readOnly.status).toBe(0);
      expect(readOnly.skipped).toEqual([{ entry: "/dev/kvm", reason: "read-only-device" }]);
      expect(JSON.parse(readOnly.stdout)).toEqual({
        "/dev/kvm": { ro: "ENOENT", rw: "ENOENT" },
      });
    },
  );

  test.runIf(HAS_DRI_RENDER)(
    "rw /dev/dri + -- /dev/dri/renderD128：单点掩蔽子节点，目录仍可访问",
    async () => {
      const workspace = await mkdtemp(join(tmpdir(), "sandbox-bwrap-ws-"));
      onTestFinished(() => rm(workspace, { recursive: true, force: true }));

      const granted = await runInBwrap(
        workspace,
        ["rw /dev/dri/renderD128"],
        probePaths(["/dev/dri/renderD128"]),
      );
      expect(granted.status).toBe(0);
      expect(JSON.parse(granted.stdout)).toEqual({
        "/dev/dri/renderD128": { ro: "ok", rw: "ok" },
      });

      const maskedChild = await runInBwrap(
        workspace,
        ["rw /dev/dri", "-- /dev/dri/renderD128"],
        probePaths(["/dev/dri/renderD128"]),
      );
      expect(maskedChild.status).toBe(0);
      expect(maskedChild.skipped).toEqual([]);
      expect(JSON.parse(maskedChild.stdout)).toEqual({
        "/dev/dri/renderD128": { ro: "EACCES", rw: "EACCES" },
      });
    },
  );

  test("hostPid：默认独立 PID namespace，开启后与调用方共享 PID namespace", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "sandbox-bwrap-ws-"));
    onTestFinished(() => rm(workspace, { recursive: true, force: true }));
    const callerNs = await readlink("/proc/self/ns/pid");

    const isolated = await runInBwrap(workspace, [], ["readlink", "/proc/self/ns/pid"]);
    expect(isolated.status).toBe(0);
    expect(isolated.stdout).not.toBe(callerNs);

    const shared = await runInBwrap(workspace, [], ["readlink", "/proc/self/ns/pid"], {
      hostPid: true,
    });
    expect(shared.status).toBe(0);
    expect(shared.stdout).toBe(callerNs);
  });
});
