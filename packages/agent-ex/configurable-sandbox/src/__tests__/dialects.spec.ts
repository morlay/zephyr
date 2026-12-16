import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { DIALECT_CAPABILITIES, dialectOf, extendConfinedArgv } from "@morlay/configurable-sandbox";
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
  await writeFile(deniedFile, "secret\n");
  await mkdir(deniedDir);
  return { root, deniedFile, deniedDir };
})();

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

  test("bwrap：缺失的 -- 路径跳过", async () => {
    const { root } = await fixtures;
    const extended = await extendConfinedArgv(
      BWRAP_ARGV,
      rules({ access: [`-- ${join(root, "missing")}`] }),
    );
    expect(extended).toEqual(BWRAP_ARGV);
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
    expect(DIALECT_CAPABILITIES.bwrap).toEqual({
      allowWrite: true,
      readOnly: true,
      denyReadWrite: true,
      denyWriteOnly: false,
    });
    expect(DIALECT_CAPABILITIES.landlock.allowWrite).toBe(true);
    expect(DIALECT_CAPABILITIES.landlock.readOnly).toBe(false);
    expect(DIALECT_CAPABILITIES["windows-acl"].allowWrite).toBe(false);
    expect(DIALECT_CAPABILITIES["windows-acl"].readOnly).toBe(false);
  });
});
