import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  DIALECT_CAPABILITIES,
  degradedRuleWarnings,
  dialectOf,
  extendConfinedArgv,
  keepCallerPidNamespace,
  type SkippedDialectEntry,
} from "@morlay/configurable-sandbox";
import { compileRules, ruleSourceOf } from "@morlay/configurable-sandbox";

/**
 * 取 argv 的第 n 项（用例验的是「第 N 段是 profile 文本」：缺了就说明形状变了）。
 * @param argv - 命令行。
 * @param index - 下标。
 * @returns 那一项。
 * @throws 没有那一项。
 */
function argvAt(argv: readonly string[], index: number): string {
  const item = argv[index];
  if (item === undefined) throw new Error(`[spec] argv 没有第 ${String(index)} 项`);
  return item;
}

const WORKSPACE = "/ws";
const fixtures = (async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "sandbox-dialects-")));
  const deniedFile = join(root, "denied.txt");
  const deniedDir = join(root, "denied");
  const deniedFifo = join(root, "denied.fifo");
  await writeFile(deniedFile, "secret\n");
  await mkdir(deniedDir);
  // FIFO 既不是目录也不是普通文件：掩蔽不了它的类型（macOS / Linux 都有 mkfifo）。
  await promisify(execFile)("mkfifo", [deniedFifo]);
  return { root, deniedFile, deniedDir, deniedFifo };
})();

/**
 * 收集一次方言扩展里被跳过的条目（调用方必须报出来的那些）。
 * @param argv - 受限命令行。
 * @param config - 规则配置。
 * @returns 扩展后的 argv 与被跳过的条目。
 */
async function extendedWithSkips(
  argv: readonly string[],
  config: { access?: string[] },
): Promise<{ extended: readonly string[]; skipped: SkippedDialectEntry[] }> {
  const skipped: SkippedDialectEntry[] = [];
  const extended = await extendConfinedArgv(argv, rules(config), {
    onSkip: (entry) => skipped.push(entry),
  });
  return { extended, skipped };
}

function rules(config: { access?: string[] }) {
  return compileRules(ruleSourceOf(config.access, {}), WORKSPACE);
}

const SEATBELT_ARGV = [
  "/usr/bin/sandbox-exec",
  "-p",
  '(version 1) (allow default) (deny file-write*) (allow file-write* (literal "/dev/null")) (allow file-write* (subpath "/ws"))',
  "--",
  "bash",
  "-c",
  "echo hi",
];

const BWRAP_ARGV = [
  "bwrap",
  "--ro-bind",
  "/",
  "/",
  "--dev",
  "/dev",
  "--tmpfs",
  "/tmp",
  "--bind",
  "/ws",
  "/ws",
  "--",
  "bash",
  "-c",
  "echo hi",
];

const LANDLOCK_ARGV = [
  "/launcher/landlock-run",
  "--ro",
  "/",
  "--rw",
  "/dev/null",
  "--rw",
  "/ws",
  "--",
  "bash",
];

const WINDOWS_ARGV = [
  "node",
  "/runner/index.js",
  "--workspace",
  "/ws",
  "--temp",
  "/tmp/dsh-x",
  "--mode",
  "workspace-write",
  "--",
  "cmd",
];

describe("dialectOf", () => {
  test("按 runner 结构识别四种方言", () => {
    expect(dialectOf(SEATBELT_ARGV)).toBe("seatbelt");
    expect(dialectOf(BWRAP_ARGV)).toBe("bwrap");
    expect(dialectOf(LANDLOCK_ARGV)).toBe("landlock");
    expect(dialectOf(WINDOWS_ARGV)).toBe("windows-acl");
    expect(dialectOf(["/custom/runner", "true"])).toBeUndefined();
  });
});

describe("extendConfinedArgv", () => {
  test("空规则原样返回", async () => {
    const extended = await extendConfinedArgv(SEATBELT_ARGV, rules({}));
    expect(extended).toEqual(SEATBELT_ARGV);
  });

  test("Seatbelt：allow 与 deny 追加到 profile 末尾（后置规则覆盖先置 allow）", async () => {
    const extended = await extendConfinedArgv(
      SEATBELT_ARGV,
      rules({ access: ["rw /cache", "-- mise.*.toml", "-- secrets"] }),
    );
    const profile = argvAt(extended, 2);
    expect(extended.slice(0, 2)).toEqual(["/usr/bin/sandbox-exec", "-p"]);
    expect(extended.slice(3)).toEqual(SEATBELT_ARGV.slice(3));
    expect(profile).toContain('(allow file-write* (subpath "/cache"))');
    expect(profile).toContain('(deny file-read* file-write* (subpath "/ws/secrets"))');
    expect(profile).toContain('(deny file-read* file-write* (regex #"^/ws/mise\\.[^/]*\\.toml$"))');
  });

  test("bwrap：allow 用 --bind-try；-- 目录用 tmpfs，其他路径绑 /dev/null", async () => {
    const { deniedFile, deniedDir } = await fixtures;
    const extended = await extendConfinedArgv(
      BWRAP_ARGV,
      rules({ access: ["rw /cache", `-- ${deniedFile}`, `-- ${deniedDir}`] }),
    );
    const separator = extended.indexOf("--");
    const additions = [
      "--bind-try",
      "/cache",
      "/cache",
      "--tmpfs",
      deniedDir,
      "--remount-ro",
      deniedDir,
      "--ro-bind",
      "/dev/null",
      deniedFile,
    ];
    expect(extended).toEqual([
      ...BWRAP_ARGV.slice(0, BWRAP_ARGV.indexOf("--")),
      ...additions,
      ...BWRAP_ARGV.slice(BWRAP_ARGV.indexOf("--")),
    ]);
    expect(separator).toBe(BWRAP_ARGV.indexOf("--") + additions.length);
  });

  test("bwrap：r- 仍是只读挂载，-- 按实际类型掩蔽", async () => {
    const { deniedFile } = await fixtures;
    const extended = (
      await extendConfinedArgv(BWRAP_ARGV, rules({ access: ["r- /config", `-- ${deniedFile}`] }))
    ).join(" ");
    expect(extended).toContain("--ro-bind-try /config /config");
    expect(extended).toContain(`--ro-bind /dev/null ${deniedFile}`);
    expect(extended).not.toContain(`--ro-bind-try ${deniedFile}`);
  });

  test("bwrap：-- 目录只保留最外层", async () => {
    const { deniedDir } = await fixtures;
    const extended = await extendConfinedArgv(
      BWRAP_ARGV,
      rules({ access: [`-- ${deniedDir}`, `-- ${join(deniedDir, "secret")}`] }),
    );
    expect(extended).toEqual([
      ...BWRAP_ARGV.slice(0, BWRAP_ARGV.indexOf("--")),
      "--tmpfs",
      deniedDir,
      "--remount-ro",
      deniedDir,
      ...BWRAP_ARGV.slice(BWRAP_ARGV.indexOf("--")),
    ]);
  });

  test("bwrap：缺失的 -- 路径跳过但不静默：交 onSkip 点名，argv 不加任何掩蔽", async () => {
    const { root } = await fixtures;
    const missing = join(root, "missing");
    const { extended, skipped } = await extendedWithSkips(BWRAP_ARGV, {
      access: [`-- ${missing}`],
    });
    expect(extended).toEqual(BWRAP_ARGV);
    expect(skipped).toEqual([{ entry: missing, reason: "missing" }]);
  });

  test("bwrap：FIFO 这类既不是目录也不是普通文件：掩蔽不了，跳过并交 onSkip 点名", async () => {
    const { deniedFifo } = await fixtures;
    const { extended, skipped } = await extendedWithSkips(BWRAP_ARGV, {
      access: [`-- ${deniedFifo}`],
    });
    expect(extended).toEqual(BWRAP_ARGV);
    expect(skipped).toEqual([{ entry: deniedFifo, reason: "unsupported-type" }]);
  });

  test("bwrap：glob 形式的 r- / -- 表达不了：跳过并逐条交 onSkip 点名", async () => {
    const { extended, skipped } = await extendedWithSkips(BWRAP_ARGV, {
      access: ["r- /ws/**/*.pem", "-- /ws/**/*.key"],
    });
    expect(extended).toEqual(BWRAP_ARGV);
    expect(skipped.map((entry) => entry.reason)).toEqual(["pattern", "pattern"]);
    expect(skipped.map((entry) => entry.entry).join(" ")).toContain(".pem");
    expect(skipped.map((entry) => entry.entry).join(" ")).toContain(".key");
  });

  test("Landlock：只追加可写授权（其 allow-list 无法表达子路径拒绝）", async () => {
    const { deniedFile } = await fixtures;
    const extended = await extendConfinedArgv(
      LANDLOCK_ARGV,
      rules({ access: ["rw /cache", `-- ${deniedFile}`] }),
    );
    expect(extended).toEqual([
      "/launcher/landlock-run",
      "--ro",
      "/",
      "--rw",
      "/dev/null",
      "--rw",
      "/ws",
      "--rw",
      "/cache",
      "--",
      "bash",
    ]);
  });

  test("bwrap：/dev 下的设备 rw 用 --dev-bind-try，例外清单走普通 --bind-try", async () => {
    const joined = (
      await extendConfinedArgv(BWRAP_ARGV, rules({ access: ["rw /dev/kvm", "rw /dev/shm"] }))
    ).join(" ");
    expect(joined).toContain("--dev-bind-try /dev/kvm /dev/kvm");
    expect(joined).toContain("--bind-try /dev/shm /dev/shm");
    expect(joined).not.toContain("--dev-bind-try /dev/shm");
  });

  test("bwrap：设备 r- 跳过并交 onSkip（read-only-device），同时压过同路径 rw", async () => {
    const { extended, skipped } = await extendedWithSkips(BWRAP_ARGV, {
      access: ["r- /dev/kvm", "r- /dev/shm"],
    });
    const joined = extended.join(" ");
    expect(joined).not.toContain("/dev/kvm");
    expect(joined).toContain("--ro-bind-try /dev/shm /dev/shm");
    expect(skipped).toEqual([{ entry: "/dev/kvm", reason: "read-only-device" }]);

    const conflicted = await extendedWithSkips(BWRAP_ARGV, {
      access: ["rw /dev/kvm", "r- /dev/kvm"],
    });
    expect(conflicted.extended).toEqual(BWRAP_ARGV);
    expect(conflicted.skipped).toEqual([{ entry: "/dev/kvm", reason: "read-only-device" }]);
  });

  test("bwrap：-- 优先于设备 rw / r- 并用 --ro-bind /dev/null 掩蔽设备节点", async () => {
    for (const grant of ["rw /dev/null", "r- /dev/null"]) {
      const { extended, skipped } = await extendedWithSkips(BWRAP_ARGV, {
        access: [grant, "-- /dev/null"],
      });
      expect(extended).toEqual([
        ...BWRAP_ARGV.slice(0, BWRAP_ARGV.indexOf("--")),
        "--ro-bind",
        "/dev/null",
        "/dev/null",
        ...BWRAP_ARGV.slice(BWRAP_ARGV.indexOf("--")),
      ]);
      expect(skipped).toEqual([]);
    }
  });

  test("bwrap：/dev/fd 与 /dev/stdin 等进程符号链接跳过并交 onSkip，不生成会崩溃的挂载", async () => {
    const { extended, skipped } = await extendedWithSkips(BWRAP_ARGV, {
      access: ["rw /dev/stdin", "r- /dev/fd", "-- /dev/stderr"],
    });
    expect(extended).toEqual(BWRAP_ARGV);
    expect(skipped).toEqual([
      { entry: "/dev/stdin", reason: "unsupported-type" },
      { entry: "/dev/fd", reason: "unsupported-type" },
      { entry: "/dev/stderr", reason: "unsupported-type" },
    ]);
  });

  test("windows-acl：无表达，保留原 argv", async () => {
    const { deniedFile } = await fixtures;
    const extended = await extendConfinedArgv(
      WINDOWS_ARGV,
      rules({ access: ["rw /cache", `-- ${deniedFile}`] }),
    );
    expect(extended).toEqual(WINDOWS_ARGV);
  });

  test("Seatbelt：r- 只 deny 写入，-- 才 deny 读", async () => {
    const profile = argvAt(
      await extendConfinedArgv(SEATBELT_ARGV, rules({ access: ["r- /config", "-- mise.toml"] })),
      2,
    );
    expect(profile).toContain('(deny file-write* (subpath "/config"))');
    expect(profile).toContain('(deny file-read* file-write* (subpath "/ws/mise.toml"))');
  });

  test("Landlock：r- 无表达，只追加 rw", async () => {
    const extended = await extendConfinedArgv(
      LANDLOCK_ARGV,
      rules({ access: ["r- /config", "rw /cache"] }),
    );
    expect(extended).toEqual([
      "/launcher/landlock-run",
      "--ro",
      "/",
      "--rw",
      "/dev/null",
      "--rw",
      "/ws",
      "--rw",
      "/cache",
      "--",
      "bash",
    ]);
  });

  test("Landlock：设备 rw 追加 --rw；设备 r- 与 -- 无表达，且覆盖同路径或子路径的 rw", async () => {
    const granted = await extendConfinedArgv(LANDLOCK_ARGV, rules({ access: ["rw /dev/kvm"] }));
    expect(granted).toEqual([
      ...LANDLOCK_ARGV.slice(0, LANDLOCK_ARGV.indexOf("--")),
      "--rw",
      "/dev/kvm",
      ...LANDLOCK_ARGV.slice(LANDLOCK_ARGV.indexOf("--")),
    ]);
    const unexpressible = await extendConfinedArgv(
      LANDLOCK_ARGV,
      rules({ access: ["r- /dev/kvm", "-- /dev/kvm"] }),
    );
    expect(unexpressible).toEqual(LANDLOCK_ARGV);
    const suppressed = await extendConfinedArgv(
      LANDLOCK_ARGV,
      rules({
        access: [
          "rw /dev/kvm",
          "-- /dev/kvm",
          "rw /dev/dri/renderD128",
          "r- /dev/dri",
          "rw /cache",
          "-- /cache",
        ],
      }),
    );
    expect(suppressed).toEqual(LANDLOCK_ARGV);
  });

  test("无法识别的 runner 在有规则时抛错（规则不能静默失效）", async () => {
    await expect(
      extendConfinedArgv(["/custom/runner", "--", "true"], rules({ access: ["-- x"] })),
    ).rejects.toThrow(/unrecognized sandbox runner argv/);
    await expect(
      extendConfinedArgv(["bwrap", "--ro-bind", "/", "/"], rules({ access: ["rw /cache"] })),
    ).rejects.toThrow(/no `--` separator/);
  });

  test("表达能力表与实现一致", () => {
    expect(DIALECT_CAPABILITIES.seatbelt.readOnly).toBe(true);
    expect(DIALECT_CAPABILITIES.seatbelt.denyReadWrite).toBe(true);
    expect(DIALECT_CAPABILITIES.seatbelt.subpathPatterns).toBe(true);
    expect(DIALECT_CAPABILITIES.bwrap).toEqual({
      allowWrite: true,
      readOnly: true,
      denyReadWrite: true,
      subpathPatterns: false,
    });
    expect(DIALECT_CAPABILITIES.landlock.allowWrite).toBe(true);
    expect(DIALECT_CAPABILITIES.landlock.readOnly).toBe(false);
    expect(DIALECT_CAPABILITIES["windows-acl"].allowWrite).toBe(false);
    expect(DIALECT_CAPABILITIES["windows-acl"].readOnly).toBe(false);
  });
});

describe("degradedRuleWarnings（装配期告警文案）", () => {
  test("linux 上的 r- / -- 说明 bwrap 的真实能力：掩蔽，而不是「退化为只拒写」", () => {
    const warnings = degradedRuleWarnings(ruleSourceOf(["-- /ws/secret"], {}), "linux");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('masks "--" with tmpfs / /dev/null');
    expect(warnings[0]).not.toContain("write-only");
  });

  test("glob 形式另起一条点名：只有 Seatbelt 能表达（不静默丢）", () => {
    const warnings = degradedRuleWarnings(ruleSourceOf(["-- **/*.pem"], {}), "linux");
    expect(warnings).toHaveLength(2);
    expect(warnings[1]).toContain("glob entries are enforced only under Seatbelt");
    expect(warnings[1]).toContain("**/*.pem");
  });

  test("darwin 不告警；win32 的 rw 另有条", () => {
    expect(degradedRuleWarnings(ruleSourceOf(["-- /ws/secret"], {}), "darwin")).toEqual([]);
    const warnings = degradedRuleWarnings(ruleSourceOf(["rw /cache"], {}), "win32");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("cannot be granted");
  });
});

describe("keepCallerPidNamespace", () => {
  test("bwrap：只去掉 runner 侧的 --unshare-pid，不动命令参数", () => {
    const argv = [
      "bwrap",
      "--ro-bind",
      "/",
      "/",
      "--unshare-pid",
      "--proc",
      "/proc",
      "--",
      "bash",
      "-c",
      "echo --unshare-pid",
    ];
    expect(keepCallerPidNamespace(argv)).toEqual([
      "bwrap",
      "--ro-bind",
      "/",
      "/",
      "--proc",
      "/proc",
      "--",
      "bash",
      "-c",
      "echo --unshare-pid",
    ]);
  });

  test("bwrap：遇 --unshare-all 或 --pidns 抛错（无法安全拆出调用方 PID namespace）", () => {
    expect(() => keepCallerPidNamespace(["bwrap", "--unshare-all", "--", "true"])).toThrow(
      /--unshare-all/,
    );
    expect(() => keepCallerPidNamespace(["bwrap", "--pidns", "3", "--", "true"])).toThrow(
      /--pidns/,
    );
  });

  test("bwrap 缺 -- 分隔符时抛错", () => {
    expect(() => keepCallerPidNamespace(["bwrap", "--unshare-pid"])).toThrow(/no `--` separator/);
  });

  test("非 bwrap 方言原样返回副本", () => {
    for (const argv of [SEATBELT_ARGV, LANDLOCK_ARGV, WINDOWS_ARGV]) {
      const result = keepCallerPidNamespace(argv);
      expect(result).toEqual(argv);
      expect(result).not.toBe(argv);
    }
  });
});
